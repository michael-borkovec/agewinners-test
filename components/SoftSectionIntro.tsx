import type { ReactNode } from "react";
import { PageSectionTitle } from "@/components/PageSectionTitle";

export default function SoftSectionIntro({
  compact = false,
  title,
  iconPath,
  description,
  actions,
  sizeClassName = "text-[1.625rem]",
}: {
  compact?: boolean;
  title: string;
  iconPath: string;
  description?: string;
  actions?: ReactNode;
  sizeClassName?: string;
}) {
  if (compact) {
    return (
      <div className="aw-section-heading flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-[#e8fbe8] via-white to-white p-4 shadow-[0_12px_30px_rgba(50,205,50,0.10)]">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <img src={iconPath} alt="" className="h-[2.1em] w-[2.1em] shrink-0" />
            <h1 className="aw-section-name text-[1.46rem] font-semibold leading-tight">{title}</h1>
          </div>
        </div>
        <div className="flex items-center justify-end gap-1">{actions}</div>
      </div>
    );
  }
  return (
    <div className="rounded-2xl bg-gradient-to-br from-[#e8fbe8] via-white to-white p-5 shadow-[0_12px_30px_rgba(50,205,50,0.10)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <PageSectionTitle title={title} iconPath={iconPath} sizeClassName={sizeClassName} />
          {description ? <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}



