"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { decodeImageFile } from "@/lib/imageDecode";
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
  const setStatus = useEditorStore((s) => s.setStatus);
  const setNotice = useEditorStore((s) => s.setNotice);

  const load = useCallback(
    async (file: File) => {
      setStatus("decoding");
      setNotice(null);
      try {
        const decoded = await decodeImageFile(file);
        setImage(decoded);
        if (decoded.warning) setNotice(decoded.warning);
      } catch (err) {
        console.error(err);
        setStatus("error");
        setNotice(
          err instanceof Error ? err.message : "Không mở được ảnh này."
        );
      }
    },
    [setImage, setStatus, setNotice]
  );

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

  return { inputRef, openPicker, onInputChange, isDragging };
}
