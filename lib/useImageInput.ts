"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import {
  decodeImageFile,
  rotateBitmap90,
  type LoadedImage,
} from "@/lib/imageDecode";
import { detectFaces, isFaceLandmarkerReady } from "@/lib/face/landmarker";
import { parseFace } from "@/lib/face/segmenter";
import { useEditorStore } from "@/store/editorStore";

/**
 * Single source of truth for getting an image into the app:
 * file picker, drag & drop (anywhere on the window), and clipboard paste.
 * Consumers render a hidden <input ref={inputRef} onChange={onInputChange} />.
 */
export function useImageInput() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const setImage = useEditorStore((s) => s.setImage);
  const replaceImage = useEditorStore((s) => s.replaceImage);
  const setStatus = useEditorStore((s) => s.setStatus);
  const setNotice = useEditorStore((s) => s.setNotice);
  const setFaceStatus = useEditorStore((s) => s.setFaceStatus);
  const setFaceResult = useEditorStore((s) => s.setFaceResult);
  const setParseResult = useEditorStore((s) => s.setParseResult);

  // Face parsing (B1): segment skin/hair once in the background after detection,
  // then refine the skin mask. Optional — if the segmenter fails to load, the
  // polygon skin mask stays in use. Guards against a superseded image.
  const runParsing = useCallback(
    async (decoded: LoadedImage) => {
      try {
        const { skin, hair } = await parseFace(
          decoded.previewBitmap,
          decoded.previewWidth,
          decoded.previewHeight
        );
        if (useEditorStore.getState().image !== decoded) return; // superseded
        setParseResult(skin, hair);
      } catch (err) {
        console.error("[GlowLens] face parsing skipped:", err);
      }
    },
    [setParseResult]
  );

  // Detect faces once per image (lazy-loads the model on first use). The store
  // builds the skin + part masks from the result. Guards against a stale result
  // overwriting a newer image.
  const runDetection = useCallback(
    async (decoded: LoadedImage) => {
      setFaceStatus(isFaceLandmarkerReady() ? "detecting" : "loading-model");
      try {
        const result = await detectFaces(decoded.previewBitmap);
        if (useEditorStore.getState().image !== decoded) return; // superseded
        setFaceResult(result.faceLandmarks);
        if (result.faceLandmarks.length === 0) {
          setNotice(
            "Không phát hiện khuôn mặt — chỉ dùng được chỉnh màu & cinematic. Mẹo: bấm nút Face ID rồi bấm vào từng mặt để đánh dấu thủ công."
          );
        } else {
          void runParsing(decoded);
        }
      } catch (err) {
        if (useEditorStore.getState().image !== decoded) return;
        console.error(err);
        setFaceStatus("error");
        setNotice(
          "Không tải được mô hình nhận diện khuôn mặt. Kiểm tra kết nối rồi thử lại."
        );
      }
    },
    [setFaceStatus, setFaceResult, setNotice, runParsing]
  );

  const load = useCallback(
    async (file: File) => {
      setStatus("decoding");
      setNotice(null);
      try {
        const decoded = await decodeImageFile(file);
        setImage(decoded);
        if (decoded.warning) setNotice(decoded.warning);
        void runDetection(decoded);
      } catch (err) {
        console.error(err);
        setStatus("error");
        setNotice(
          err instanceof Error ? err.message : "Không mở được ảnh này."
        );
      }
    },
    [setImage, setStatus, setNotice, runDetection]
  );

  // Rotate the current image 90° CW: re-bake both bitmaps (lossless), swap the
  // stored dims, then re-detect on the new orientation.
  const rotate = useCallback(async () => {
    const cur = useEditorStore.getState().image;
    if (!cur) return;
    const [previewBitmap, fullBitmap] = await Promise.all([
      rotateBitmap90(cur.previewBitmap),
      rotateBitmap90(cur.fullBitmap),
    ]);
    const rotated: LoadedImage = {
      ...cur,
      previewBitmap,
      fullBitmap,
      previewWidth: cur.previewHeight,
      previewHeight: cur.previewWidth,
      fullWidth: cur.fullHeight,
      fullHeight: cur.fullWidth,
    };
    replaceImage(rotated);
    void runDetection(rotated);
  }, [replaceImage, runDetection]);

  const openPicker = useCallback(() => inputRef.current?.click(), []);

  const onInputChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) void load(file);
      e.target.value = ""; // allow re-selecting the same file
    },
    [load]
  );

  // Window-level drag & drop + paste.
  useEffect(() => {
    const firstImage = (list?: FileList | null): File | undefined => {
      if (!list) return undefined;
      for (const f of Array.from(list)) {
        if (f.type.startsWith("image/")) return f;
      }
      return undefined;
    };

    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    };
    const onDragLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const file = firstImage(e.dataTransfer?.files);
      if (file) void load(file);
    };
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            void load(file);
            break;
          }
        }
      }
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, [load]);

  return { inputRef, openPicker, onInputChange, isDragging, rotate };
}
