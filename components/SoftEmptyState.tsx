import type { ReactNode } from "react";

export default function SoftEmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="py-5">
      <div className="text-sm font-semibold text-slate-950">{title}</div>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-700">{text}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

