"use client";

import type { MakeupState } from "@/lib/makeup";
import { useEditorStore } from "@/store/editorStore";

// A few tasteful swatches per makeup item.
const LIP_COLORS = ["#c8425f", "#a83250", "#e0697e", "#8f2d3f", "#d4756b"];
const BLUSH_COLORS = ["#e87a8f", "#f0959f", "#d98a72", "#e26d84"];
const SHADOW_COLORS = ["#9a6274", "#7a5a86", "#b98a5a", "#6a6f8a", "#5a5a5a"];

function Swatches({
  colors,
  value,
  onPick,
  disabled,
}: {
  colors: string[];
  value: string;
  onPick: (c: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-1.5">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          disabled={disabled}
          onClick={() => onPick(c)}
          aria-pressed={value.toLowerCase() === c.toLowerCase()}
          className={`h-5 w-5 rounded-full ring-1 transition ${
            value.toLowerCase() === c.toLowerCase()
              ? "ring-2 ring-white"
              : "ring-inset ring-black/30 hover:ring-white/60"
          }`}
          style={{ backgroundColor: c }}
          title={c}
        />
      ))}
    </div>
  );
}

function AmountRow({
  label,
  amount,
  onChange,
  disabled,
  children,
}: {
  label: string;
  amount: number;
  onChange: (v: number) => void;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className={disabled ? "pointer-events-none opacity-40" : ""}>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="text-neutral-300">{label}</span>
        <span
          className={`tabular-nums ${amount > 0 ? "text-sky-300" : "text-neutral-500"}`}
        >
          {amount}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={amount}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-neutral-700"
        />
        {children}
      </div>
    </div>
  );
}

/** Makeup panel (B4): colour swatch + intensity per item, bound to store.makeup. */
export default function MakeupControls({ disabled }: { disabled?: boolean }) {
  const makeup = useEditorStore((s) => s.makeup);
  const setMakeup = useEditorStore((s) => s.setMakeup);
  const set = (v: Partial<MakeupState>) => setMakeup(v);

  return (
    <div className="flex flex-col gap-3">
      <AmountRow
        label="Son môi"
        amount={makeup.lipAmount}
        onChange={(v) => set({ lipAmount: v })}
        disabled={disabled}
      >
        <Swatches
          colors={LIP_COLORS}
          value={makeup.lipColor}
          onPick={(c) => set({ lipColor: c })}
          disabled={disabled}
        />
      </AmountRow>
      <AmountRow
        label="Má hồng"
        amount={makeup.blushAmount}
        onChange={(v) => set({ blushAmount: v })}
        disabled={disabled}
      >
        <Swatches
          colors={BLUSH_COLORS}
          value={makeup.blushColor}
          onPick={(c) => set({ blushColor: c })}
          disabled={disabled}
        />
      </AmountRow>
      <AmountRow
        label="Phấn mắt"
        amount={makeup.eyeshadowAmount}
        onChange={(v) => set({ eyeshadowAmount: v })}
        disabled={disabled}
      >
        <Swatches
          colors={SHADOW_COLORS}
          value={makeup.eyeshadowColor}
          onPick={(c) => set({ eyeshadowColor: c })}
          disabled={disabled}
        />
      </AmountRow>
      <AmountRow
        label="Kẻ mắt"
        amount={makeup.eyelinerAmount}
        onChange={(v) => set({ eyelinerAmount: v })}
        disabled={disabled}
      />
    </div>
  );
}
