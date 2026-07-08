"use client";

import { PRESETS, type Preset } from "@/lib/presets";
import { useEditorStore } from "@/store/editorStore";

/**
 * Composite preset picker (B5). One tap resets everything to defaults, then
 * applies the preset's slider stack + makeup + LUT. The user keeps editing from
 * there (it sets starting values, it is not a locked mode).
 */
export default function PresetPicker({ disabled }: { disabled?: boolean }) {
  const resetAll = useEditorStore((s) => s.resetAll);
  const applySliders = useEditorStore((s) => s.applySliders);
  const setMakeup = useEditorStore((s) => s.setMakeup);
  const setLut = useEditorStore((s) => s.setLut);

  const apply = (p: Preset) => {
    resetAll();
    applySliders(p.sliders);
    setMakeup(p.makeup);
    setLut(p.lutId);
  };

  return (
    <div
      className={`grid grid-cols-2 gap-2 ${disabled ? "pointer-events-none opacity-40" : ""}`}
    >
      {PRESETS.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={() => apply(p)}
          title={p.blurb}
          className="flex flex-col gap-1 rounded-lg border border-neutral-800 bg-neutral-900/60 p-2 text-left transition hover:border-neutral-600 hover:bg-neutral-800/60"
        >
          <span className="text-xs font-medium text-neutral-200">{p.name}</span>
          <span className="line-clamp-2 text-[10px] leading-tight text-neutral-500">
            {p.blurb}
          </span>
          <span className="mt-0.5 flex gap-1">
            {[p.makeup.lipColor, p.makeup.blushColor, p.makeup.eyeshadowColor]
              .filter((c): c is string => !!c)
              .map((c, i) => (
                <span
                  key={i}
                  className="h-3 w-3 rounded-full ring-1 ring-inset ring-black/30"
                  style={{ backgroundColor: c }}
                />
              ))}
          </span>
        </button>
      ))}
    </div>
  );
}
