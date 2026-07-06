"use client";

import { SLIDER_DEFAULTS, type SliderKey, useEditorStore } from "@/store/editorStore";

interface SliderControlProps {
  sliderKey: SliderKey;
  label: string;
  min?: number;
  max?: number;
  disabled?: boolean;
}

/**
 * One labelled slider bound to the store. Updates while dragging (input
 * event), shows its numeric value, marks a center tick for bipolar sliders,
 * and resets to default on double-click (spec §4.6).
 */
export default function SliderControl({
  sliderKey,
  label,
  min = 0,
  max = 100,
  disabled = false,
}: SliderControlProps) {
  const value = useEditorStore((s) => s.sliders[sliderKey]);
  const setSlider = useEditorStore((s) => s.setSlider);
  const resetSlider = useEditorStore((s) => s.resetSlider);

  const def = SLIDER_DEFAULTS[sliderKey];
  const bipolar = min < 0;
  const changed = value !== def;
  const display = bipolar && value > 0 ? `+${value}` : `${value}`;

  return (
    <div className={disabled ? "pointer-events-none opacity-40" : ""}>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-neutral-300">{label}</span>
        <span
          className={`tabular-nums ${changed ? "text-sky-300" : "text-neutral-500"}`}
        >
          {display}
        </span>
      </div>
      <div className="relative flex items-center">
        {bipolar && (
          <span
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 h-2.5 w-px -translate-x-1/2 -translate-y-1/2 bg-neutral-600"
          />
        )}
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          disabled={disabled}
          title="Kéo để chỉnh · double-click để đặt lại"
          onChange={(e) => setSlider(sliderKey, Number(e.target.value))}
          onDoubleClick={() => resetSlider(sliderKey)}
          className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-neutral-700"
        />
      </div>
    </div>
  );
}
