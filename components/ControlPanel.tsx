"use client";

import SliderControl from "@/components/SliderControl";
import { useEditorStore } from "@/store/editorStore";

/**
 * Right-hand control panel.
 * - Màu (M1): live whole-image color sliders.
 * - Da (M3) / Cinematic (M4): placeholders until those milestones.
 */
export default function ControlPanel() {
  const image = useEditorStore((s) => s.image);
  const notice = useEditorStore((s) => s.notice);
  const resetAll = useEditorStore((s) => s.resetAll);
  const faceStatus = useEditorStore((s) => s.faceStatus);
  const hasFace = useEditorStore((s) => s.hasFace);
  const faceCount = useEditorStore((s) => s.faces.length);
  const selectedFace = useEditorStore((s) => s.selectedFace);
  const showLandmarks = useEditorStore((s) => s.showLandmarks);
  const setShowLandmarks = useEditorStore((s) => s.setShowLandmarks);
  const hasImage = !!image;

  return (
    <aside className="flex w-[320px] shrink-0 flex-col overflow-y-auto border-l border-neutral-800 bg-neutral-950/60">
      <div className="flex flex-col gap-5 p-4">
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!hasImage}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-500/15 px-3 py-2.5 text-sm font-medium text-sky-300 ring-1 ring-inset ring-sky-500/30 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            title="Tự động phân tích và cân chỉnh — M3.5"
          >
            ⚡ Tự động
          </button>
          <button
            type="button"
            disabled={!hasImage}
            onClick={resetAll}
            className="rounded-lg px-3 py-2.5 text-sm text-neutral-400 ring-1 ring-inset ring-neutral-800 transition-colors hover:bg-neutral-800 hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
            title="Đặt lại toàn bộ"
          >
            Đặt lại
          </button>
        </div>

        <Section title="Da">
          {faceStatus === "none" ? (
            <Placeholder>Không phát hiện khuôn mặt — nhóm da đã tắt.</Placeholder>
          ) : (
            <div className="flex flex-col gap-3">
              <SliderControl
                sliderKey="smooth"
                label="Mịn da"
                disabled={!hasFace}
              />
              <SliderControl
                sliderKey="whiten"
                label="Trắng da"
                disabled={!hasFace}
              />
              <SliderControl
                sliderKey="evenTone"
                label="Đều màu"
                disabled={!hasFace}
              />
            </div>
          )}
        </Section>

        <Section title="Ánh sáng & Màu">
          <div className="flex flex-col gap-3">
            <SliderControl
              sliderKey="brightness"
              label="Độ sáng"
              min={-100}
              max={100}
              disabled={!hasImage}
            />
            <SliderControl
              sliderKey="contrast"
              label="Tương phản"
              min={-100}
              max={100}
              disabled={!hasImage}
            />
            <SliderControl
              sliderKey="temperature"
              label="Nhiệt độ màu"
              min={-100}
              max={100}
              disabled={!hasImage}
            />
            <SliderControl
              sliderKey="tint"
              label="Tint"
              min={-100}
              max={100}
              disabled={!hasImage}
            />
            <SliderControl
              sliderKey="saturation"
              label="Bão hòa"
              min={-100}
              max={100}
              disabled={!hasImage}
            />
          </div>
        </Section>

        <Section title="Cinematic">
          <Placeholder>LUT · Cường độ · Vignette · Grain — M4</Placeholder>
        </Section>
      </div>

      <div className="mt-auto p-4">
        {faceStatus === "done" && selectedFace !== null && (
          <p className="mb-2 rounded-lg bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 ring-1 ring-inset ring-emerald-500/20">
            Đang chỉnh riêng mặt #{selectedFace + 1} (viền xanh). Bấm lại vào mặt
            đó để chỉnh tất cả.
          </p>
        )}
        {faceStatus === "done" && (
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="text-neutral-400">
              Đã nhận diện {faceCount} khuôn mặt
              {faceCount > 1 ? " — bấm 1 mặt để chỉnh riêng" : ""}
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 text-neutral-500">
              <input
                type="checkbox"
                checked={showLandmarks}
                onChange={(e) => setShowLandmarks(e.target.checked)}
                className="accent-sky-400"
              />
              Landmarks
            </label>
          </div>
        )}
        {notice ? (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 ring-1 ring-inset ring-amber-500/20">
            {notice}
          </p>
        ) : (
          <p className="text-xs text-neutral-600">
            {hasImage
              ? "Kéo slider — preview cập nhật ngay. Double-click để đặt lại 1 slider."
              : "Thả một ảnh để bắt đầu."}
          </p>
        )}
      </div>
    </aside>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Placeholder({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-neutral-800 px-3 py-4 text-xs text-neutral-600">
      {children}
    </div>
  );
}
