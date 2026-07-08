"use client";

import { useState } from "react";
import Image from "next/image";
import EditorCanvas from "@/components/EditorCanvas";
import Dropzone from "@/components/Dropzone";
import ControlPanel from "@/components/ControlPanel";
import LandmarkOverlay from "@/components/LandmarkOverlay";
import PartsOverlay from "@/components/PartsOverlay";
import FaceFrames from "@/components/FaceFrames";
import FaceStatusPill from "@/components/FaceStatusPill";
import CanvasToolbar from "@/components/CanvasToolbar";
import { useImageInput } from "@/lib/useImageInput";
import { exportImage } from "@/lib/exportImage";
import { useEditorStore } from "@/store/editorStore";

export default function Home() {
  const image = useEditorStore((s) => s.image);
  const status = useEditorStore((s) => s.status);
  const setNotice = useEditorStore((s) => s.setNotice);
  const markMode = useEditorStore((s) => s.markMode);
  const setMarkMode = useEditorStore((s) => s.setMarkMode);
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
          <Image
            src="/icons/logo.png"
            alt="GlowLens"
            width={20}
            height={20}
            className="rounded-md"
          />
          <span className="text-sm font-semibold tracking-tight">GlowLens</span>
        </div>

        <div className="flex items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => setMarkMode(!markMode)}
            disabled={!image}
            aria-pressed={markMode}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
              markMode
                ? "bg-sky-500/20 text-sky-300 ring-1 ring-inset ring-sky-500/40"
                : "text-neutral-300 hover:bg-neutral-800"
            }`}
            title="Đánh dấu khuôn mặt thủ công (Face ID)"
          >
            <Image
              src="/icons/face-id.png"
              alt=""
              width={16}
              height={16}
              className="invert"
            />
            <span className="hidden sm:inline">Face ID</span>
          </button>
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
          <PartsOverlay />
          <FaceFrames />
          <FaceStatusPill />
          {markMode && (
            <div className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2">
              <div className="rounded-full bg-sky-500/90 px-3 py-1.5 text-center text-xs font-medium text-white shadow-lg">
                Bấm vào khuôn mặt bị thiếu để đánh dấu · bấm vào viền để chọn mặt
              </div>
            </div>
          )}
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
