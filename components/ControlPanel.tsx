"use client";

import { useEditorStore } from "@/store/editorStore";

/**
 * Right-hand control panel. M0: structural shell showing the three groups
 * (Da / Màu / Cinematic) and the Auto button, plus the load/notice state.
 * Sliders become interactive at M1 (color) and M3 (skin) / M4 (cinematic).
 */
export default function ControlPanel() {
  const image = useEditorStore((s) => s.image);
  const notice = useEditorStore((s) => s.notice);
  const hasImage = !!image;

  return (
    <aside className="flex w-[320px] shrink-0 flex-col overflow-y-auto border-l border-neutral-800 bg-neutral-950/60">
      <div className="flex flex-col gap-5 p-4">
        <button
          type="button"
          disabled={!hasImage}
          className="flex items-center justify-center gap-2 rounded-lg bg-sky-500/15 px-3 py-2.5 text-sm font-medium text-sky-300 ring-1 ring-inset ring-sky-500/30 transition-colors hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
          title="Tự động phân tích và cân chỉnh (sắp có ở M3.5)"
        >
          ⚡ Tự động
        </button>

        <Section title="Da">
          <Placeholder>Mịn da · Trắng da · Đều màu — M3</Placeholder>
        </Section>

        <Section title="Ánh sáng & Màu">
          <Placeholder>
            Sáng · Tương phản · Nhiệt độ · Tint · Bão hòa — M1
          </Placeholder>
        </Section>

        <Section title="Cinematic">
          <Placeholder>LUT · Cường độ · Vignette · Grain — M4</Placeholder>
        </Section>
      </div>

      <div className="mt-auto p-4">
        {notice ? (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 ring-1 ring-inset ring-amber-500/20">
            {notice}
          </p>
        ) : (
          <p className="text-xs text-neutral-600">
            {hasImage
              ? "Điều khiển sẽ hoạt động ở các bước tiếp theo."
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
