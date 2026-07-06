"use client";

import { useState } from "react";
import EditorCanvas from "@/components/EditorCanvas";
import Dropzone from "@/components/Dropzone";
import ControlPanel from "@/components/ControlPanel";
import LandmarkOverlay from "@/components/LandmarkOverlay";
import FaceStatusPill from "@/components/FaceStatusPill";
import CanvasToolbar from "@/components/CanvasToolbar";
import { useImageInput } from "@/lib/useImageInput";
import { exportImage } from "@/lib/exportImage";
import { useEditorStore } from "@/store/editorStore";

export default function Home() {
  const image = useEditorStore((s) => s.image);
  const status = useEditorStore((s) => s.status);
  const setNotice = useEditorStore((s) => s.setNotice);
  const { inputRef, openPicker, onInputChange, isDragging, rotate } =
    useImageInput();
  const [exporting, setExporting] = useState(false);

  const onExport = async () => {
    if (!image || exporting) return;
    setExporting(true);
    try {
      await exportImage(image, "jpeg");
    } catch (err) {
      console.error(err);
      setNotice(err instanceof Error ? err.message : "Xuất ảnh thất bại.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[#111] text-neutral-200">
      <header className="flex shrink-0 items-center justify-between border-b border-neutral-800 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span
            className="inline-block h-4 w-4 rounded-full bg-gradient-to-br from-sky-400 to-fuchsia-400"
            aria-hidden
          />
          <span className="text-sm font-semibold tracking-tight">GlowLens</span>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <button
            type="button"
            onClick={openPicker}
            className="rounded-md px-3 py-1.5 text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            Ảnh mới
          </button>
          <button
            type="button"
            disabled
            className="rounded-md px-3 py-1.5 text-neutral-500 disabled:cursor-not-allowed"
            title="So sánh trước/sau — M5"
          >
            So sánh
          </button>
          <button
            type="button"
            onClick={onExport}
            disabled={!image || exporting}
            className="rounded-md bg-sky-500 px-3 py-1.5 font-medium text-white transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {exporting ? "Đang tải…" : "Tải xuống"}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1">
          <EditorCanvas />
          <LandmarkOverlay />
          <FaceStatusPill />
          {image && <CanvasToolbar onRotate={rotate} />}
          <Dropzone
            visible={!image}
            isDragging={isDragging}
            decoding={status === "decoding"}
            onPick={openPicker}
          />
        </main>
        <ControlPanel />
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={onInputChange}
      />
    </div>
  );
}
