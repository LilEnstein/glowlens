"use client";

import Image from "next/image";
import SliderControl from "@/components/SliderControl";
import LutPicker from "@/components/LutPicker";
import MakeupControls from "@/components/MakeupControls";
import PresetPicker from "@/components/PresetPicker";
import { computeAutoPreset } from "@/lib/autoAdjust";
import { applyAdjustments } from "@/lib/gl/applyState";
import { rendererHandle } from "@/lib/gl/rendererHandle";
import { FACE_SLIDER_KEYS, useEditorStore } from "@/store/editorStore";

/**
 * Right-hand control panel.
 * - Màu (M1): live whole-image color sliders.
 * - Da (M3) / Cinematic (M4): placeholders until those milestones.
 */
export default function ControlPanel() {
  const image = useEditorStore((s) => s.image);
  const notice = useEditorStore((s) => s.notice);
  const resetAll = useEditorStore((s) => s.resetAll);
  const applySliders = useEditorStore((s) => s.applySliders);
  const faceStatus = useEditorStore((s) => s.faceStatus);
  const hasFace = useEditorStore((s) => s.hasFace);
  const faceCount = useEditorStore((s) => s.faces.length);
  const selectedFace = useEditorStore((s) => s.selectedFace);
  const showLandmarks = useEditorStore((s) => s.showLandmarks);
  const setShowLandmarks = useEditorStore((s) => s.setShowLandmarks);
  const showParts = useEditorStore((s) => s.showParts);
  const setShowParts = useEditorStore((s) => s.setShowParts);
  const lutId = useEditorStore((s) => s.lutId);
  const hasImage = !!image;

  // Boolean selectors → the panel only re-renders when these flip, not on every
  // slider tick. canCommit = there's a masked face edit worth baking.
  const canCommit = useEditorStore(
    (s) =>
      s.mask != null &&
      (FACE_SLIDER_KEYS.some((k) => s.sliders[k] > 0) ||
        s.makeup.lipAmount > 0 ||
        s.makeup.blushAmount > 0 ||
        s.makeup.eyeshadowAmount > 0 ||
        s.makeup.eyelinerAmount > 0)
  );
  const canUndo = useEditorStore((s) => s.history.length > 0);

  const runAuto = () => {
    const st = useEditorStore.getState();
    if (!st.image) return;
    const preset = computeAutoPreset(
      st.image.previewBitmap,
      st.mask,
      st.faces
    );
    if (Object.keys(preset).length > 0) applySliders(preset);
  };

  // Bake the current face's skin/enhance/makeup/shape into the pixels so the
  // next person can be edited independently. GPU work runs on the live renderer.
  const commitFace = async () => {
    const r = rendererHandle.current;
    const st = useEditorStore.getState();
    if (!r || !st.image) return;
    applyAdjustments(r, st); // ensure the bake matches exactly what's on screen
    const canvas = r.bakeFacePasses();
    if (!canvas) return;
    const baked = await createImageBitmap(canvas);
    useEditorStore.getState().commitFaceEdits(baked);
  };

  return (
    <aside className="flex w-[320px] shrink-0 flex-col overflow-y-auto border-l border-neutral-800 bg-neutral-950/60">
      <div className="flex flex-col gap-5 p-4">
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!hasImage || !hasFace}
            onClick={runAuto}
            className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-500/15 px-3 py-2.5 text-sm font-medium text-sky-300 ring-1 ring-inset ring-sky-500/30 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
            title="Phân tích da & ánh sáng rồi đặt preset hợp lý"
          >
            <Image
              src="/icons/magic.png"
              alt=""
              width={16}
              height={16}
              className="invert"
            />
            Tự động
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

        {(canCommit || canUndo) && (
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!canCommit}
              onClick={commitFace}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-500/15 px-3 py-2.5 text-sm font-medium text-emerald-300 ring-1 ring-inset ring-emerald-500/30 transition-colors hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
              title="Áp chỉnh sửa da/chi tiết/trang điểm/hình dáng vào ảnh, rồi chỉnh người tiếp theo"
            >
              <Image
                src="/icons/check.png"
                alt=""
                width={16}
                height={16}
              />
              Lưu mặt này
            </button>
            <button
              type="button"
              disabled={!canUndo}
              onClick={() => useEditorStore.getState().undoCommit()}
              className="rounded-lg px-3 py-2.5 text-sm text-neutral-400 ring-1 ring-inset ring-neutral-800 transition-colors hover:bg-neutral-800 hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
              title="Hoàn tác lần lưu gần nhất"
            >
              ↶ Hoàn tác
            </button>
          </div>
        )}

        <Section title="Preset">
          <PresetPicker disabled={!hasImage} />
        </Section>

        <Section title="Hình dáng">
          {faceStatus === "none" ? (
            <Placeholder>Không phát hiện khuôn mặt — nhóm hình dáng đã tắt.</Placeholder>
          ) : (
            <div className="flex flex-col gap-3">
              <SliderControl
                sliderKey="eyeSize"
                label="To mắt"
                disabled={!hasFace}
              />
              <SliderControl
                sliderKey="noseSlim"
                label="Thon mũi"
                disabled={!hasFace}
              />
              <SliderControl
                sliderKey="noseLift"
                label="Nâng mũi"
                disabled={!hasFace}
              />
              <SliderControl
                sliderKey="faceSlim"
                label="Thon mặt"
                disabled={!hasFace}
              />
              <SliderControl
                sliderKey="chinV"
                label="Cằm V-line"
                disabled={!hasFace}
              />
            </div>
          )}
        </Section>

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
                sliderKey="brighten"
                label="Sáng da"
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
              <SliderControl
                sliderKey="redness"
                label="Giảm đỏ"
                disabled={!hasFace}
              />
            </div>
          )}
        </Section>

        <Section title="Chi tiết">
          {faceStatus === "none" ? (
            <Placeholder>Không phát hiện khuôn mặt — nhóm chi tiết đã tắt.</Placeholder>
          ) : (
            <div className="flex flex-col gap-3">
              <SliderControl sliderKey="eye" label="Mắt" disabled={!hasFace} />
              <SliderControl sliderKey="lip" label="Môi" disabled={!hasFace} />
              <SliderControl sliderKey="hair" label="Tóc" disabled={!hasFace} />
            </div>
          )}
        </Section>

        <Section title="Trang điểm">
          {faceStatus === "none" ? (
            <Placeholder>Không phát hiện khuôn mặt — trang điểm đã tắt.</Placeholder>
          ) : (
            <MakeupControls disabled={!hasFace} />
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
            <SliderControl
              sliderKey="shadowLift"
              label="Nâng vùng tối"
              disabled={!hasImage}
            />
            <SliderControl
              sliderKey="highlightRecovery"
              label="Cứu vùng sáng"
              disabled={!hasImage}
            />
          </div>
        </Section>

        <Section title="Cinematic">
          <div className="flex flex-col gap-3">
            <LutPicker disabled={!hasImage} />
            <SliderControl
              sliderKey="lutIntensity"
              label="Cường độ LUT"
              disabled={!hasImage || !lutId}
            />
            <SliderControl
              sliderKey="vignette"
              label="Vignette"
              disabled={!hasImage}
            />
            <SliderControl
              sliderKey="grain"
              label="Hạt phim"
              disabled={!hasImage}
            />
          </div>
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
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-neutral-500">
                <input
                  type="checkbox"
                  checked={showLandmarks}
                  onChange={(e) => setShowLandmarks(e.target.checked)}
                  className="accent-sky-400"
                />
                Landmarks
              </label>
              <label className="flex cursor-pointer items-center gap-1.5 text-neutral-500">
                <input
                  type="checkbox"
                  checked={showParts}
                  onChange={(e) => setShowParts(e.target.checked)}
                  className="accent-sky-400"
                />
                Vùng
              </label>
            </div>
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
