/**
 * File purpose
 * - Render AW age trajectory chart across multiple time windows
 * - Show AW age against continuous real age at each point
 * - Use dates for short ranges and continuous real age for long ranges
 *
 * Related APIs, components, or modules
 * - lib/api/stats
 * - app/stats/page.tsx
 */

"use client";

import { usePlotWidth } from "./usePlotWidth";
import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { getMyAwAgeTrajectory, getMyRealVsGuessedRows, type AwAgeTrajectoryRow, type AwAgeTrajectoryView } from "@/lib/api/stats";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";
import AwAgePointPhotos from "@/components/stats/AwAgePointPhotos";
import CloseButton from "@/components/CloseButton";
import SeasonalChartBackground from "@/components/stats/SeasonalChartBackground";

function buildTicks(min: number, max: number, count = 6): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (max <= min) return [min];

  const rawStep = (max - min) / count;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let niceStep = magnitude;
  if (normalized >= 5) niceStep = 5 * magnitude;
  else if (normalized >= 2) niceStep = 2 * magnitude;

  const start = Math.ceil(min / niceStep) * niceStep;
  const ticks: number[] = [];

  for (let v = start; v <= max + 0.0001; v += niceStep) {
    ticks.push(Number(v.toFixed(10)));
  }

  if (ticks.length === 0) ticks.push(min, max);
  return Array.from(new Set(ticks));
}

function hasValidAwPoint(row: { aw_age_at_point: number | null; images_used: number }) {
  return typeof row.aw_age_at_point === "number" && Number.isFinite(row.aw_age_at_point) && row.aw_age_at_point > 0 && row.images_used > 0;
}

function expectedGapMs(view: AwAgeTrajectoryView) {
  const dayMs = 24 * 60 * 60 * 1000;
  if (view === "50d") return 4 * dayMs;
  if (view === "1y") return 45 * dayMs;
  return 1.25 * 365.25 * dayMs;
}

function parseDateSafe(iso: string): Date | null {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmt1(n: number | null | undefined, fallback = "—") {
  if (typeof n !== "number" || !Number.isFinite(n)) return fallback;
  return n.toFixed(1).replace(".", ",");
}

function ageAppearanceText(realAge: number | null | undefined, awAge: number | null | undefined) {
  if (typeof realAge !== "number" || !Number.isFinite(realAge)) return "";
  if (typeof awAge !== "number" || !Number.isFinite(awAge)) return "";

  const ageDifference = awAge - realAge;
  if (Math.abs(ageDifference) < 0.5) return "Působíš na svůj věk";
  const direction = ageDifference < 0 ? "mladší" : "starší";
  return `Podle tipů působíš o ${fmt1(Math.abs(ageDifference))} roku ${direction}`;
}

function trajectoryPointColor(difference: number) {
  const intensity = Math.min(100, Math.max(0, (Math.abs(difference) - 0.5) * 40));
  const direction = difference > 0 ? "older" : "younger";
  return `color-mix(in srgb, var(--aw-chart-${direction}) ${intensity}%, var(--aw-chart-neutral))`;
}

const MISSING_AW_VALUE_TEXT = "Pro toto období není k dispozici hodnota AW věku.";
const LEADING_GAP_TEXT = "Pro toto období zatím chybí vyhodnocené fotky. Přidej fotky nebo získej tipy k těm, které už máš.";

type ChartPointRow = AwAgeTrajectoryRow & {
  real_age_chart: number;
  point_time_ms: number;
};

function formatPointDate(pointDate: string) {
  return parseDateSafe(pointDate)?.toLocaleDateString("cs-CZ", { timeZone: "UTC" }) ?? pointDate;
}

function getViewStartDate(view: AwAgeTrajectoryView): Date | null {
  if (view === "life") return null;
  const start = new Date();
  if (view === "50d") start.setDate(start.getDate() - 49);
  if (view === "1y") start.setFullYear(start.getFullYear() - 1);
  if (view === "10y") start.setFullYear(start.getFullYear() - 10);
  return start;
}

function usesDateXAxis(view: AwAgeTrajectoryView) {
  return view === "50d" || view === "1y";
}

function buildDateTicks(rows: ChartPointRow[], count = 6): number[] {
  if (rows.length === 0) return [];
  if (rows.length === 1) return [rows[0].point_time_ms];

  const ticks = new Set<number>();
  for (let index = 0; index <= count; index += 1) {
    const rowIndex = Math.round((index * (rows.length - 1)) / count);
    ticks.add(rows[rowIndex].point_time_ms);
  }
  return [...ticks].sort((a, b) => a - b);
}

function formatDateTick(pointTimeMs: number, view: AwAgeTrajectoryView) {
  const date = new Date(pointTimeMs);
  if (view === "50d") return date.toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric" });
  if (view === "1y") return date.toLocaleDateString("cs-CZ", { month: "short", year: "2-digit" });
  return String(date.getFullYear());
}

export default function AwAgeTrajectoryChart(props: {
  view: AwAgeTrajectoryView;
  tags: string[];
  includeExperimental: boolean;
  refreshKey?: number;
}) {
  const { view, tags, includeExperimental, refreshKey = 0 } = props;
  const tagKey = tags.join("|");
  const activeTags = useMemo(() => (tagKey ? tagKey.split("|").filter(Boolean) : []), [tagKey]);
  const usesDailySnapshots = isCloudflareBackend && view === "50d" && activeTags.length === 0 && !includeExperimental;
  const usesHistoricalWindows = isCloudflareBackend && view !== "50d";
  const {width: W, ref: plotRef} = usePlotWidth();
  const [rows, setRows] = useState<AwAgeTrajectoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPoint, setSelectedRow] = useState<ChartPointRow | null>(null);
  const gradientId = useId().replace(/:/g, "");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);

      try {
        const start = getViewStartDate(view);
        const useTrajectory = isCloudflareBackend && (view !== "50d" || (activeTags.length === 0 && !includeExperimental));
        const data = useTrajectory
          ? await getMyAwAgeTrajectory(view, { tags: activeTags, includeExperimental })
          : (await getMyRealVsGuessedRows({ tags: activeTags, includeExperimental }))
          .filter((row) => {
            const date = row.taken_at ? new Date(row.taken_at) : null;
            return !!date && !Number.isNaN(date.getTime()) && (!start || date >= start);
          })
          .map((row) => ({
            point_date: String(row.taken_at),
            real_age_at_point: typeof row.real_age_years === "number" ? row.real_age_years : Number(row.real_age_years ?? NaN),
            aw_age_at_point:
              typeof row.aw_age_image === "number"
                ? row.aw_age_image
                : row.aw_age_image == null
                  ? Number(row.avg_guessed_age ?? NaN)
                  : Number(row.aw_age_image),
            images_used: 1,
            image_id: row.id,
          }));
        if (!cancelled) {
          setRows(
            (data ?? [])
              .filter((r) => !!r.point_date)
              .map((r) => ({
                ...r,
                real_age_at_point: r.real_age_at_point != null && Number.isFinite(Number(r.real_age_at_point)) ? Number(r.real_age_at_point) : null,
                aw_age_at_point: r.aw_age_at_point != null && Number.isFinite(Number(r.aw_age_at_point)) ? Number(r.aw_age_at_point) : null,
              }))
          );
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Graf se nepodařilo načíst.");
          setRows([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [view, activeTags, includeExperimental, refreshKey]);

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => new Date(a.point_date).getTime() - new Date(b.point_date).getTime());
  }, [rows]);

  const chartRows = useMemo(() => {
    if (sortedRows.length === 0) return [];

    return sortedRows
      .map((r) => {
        const pointDate = parseDateSafe(r.point_date);
        const realAgeAtPoint = r.real_age_at_point;

        return {
          ...r,
          real_age_chart: realAgeAtPoint,
          point_time_ms: pointDate?.getTime() ?? Number.NaN,
        };
      })
      .filter(
        (r): r is ChartPointRow =>
          typeof r.real_age_chart === "number" && Number.isFinite(r.real_age_chart) && Number.isFinite(r.point_time_ms)
      );
  }, [sortedRows]);
  const selectedRow = selectedPoint
    ? chartRows.find((row) => row.point_date === selectedPoint.point_date && row.image_id === selectedPoint.image_id)
    : null;

  if (loading) {
    return <div className="py-4 text-sm text-slate-600">Načítám graf…</div>;
  }

  if (error) {
    return <div className="rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>;
  }

  const drawableRows = chartRows.filter(hasValidAwPoint);

  if (drawableRows.length === 0) {
    return <div className="py-4 text-sm text-slate-600">Zatím nejsou data pro graf.</div>;
  }


  const H = Math.min(430, Math.max(245, W * 0.62));
  const padLeft = 64;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 62;
  const plotW = W - padLeft - padRight;
  const plotH = H - padTop - padBottom;
  const backgroundHalfWidth = Math.min(plotW / 2, plotH * 724 / 1086);

  const dateXAxis = usesDateXAxis(view);
  const xs = chartRows.map((r) => (dateXAxis ? r.point_time_ms : r.real_age_chart));
  const ys = chartRows
    .flatMap((r) => [r.real_age_chart, r.aw_age_at_point])
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.floor(Math.min(...ys) - 1);
  const maxY = Math.ceil(Math.max(...ys) + 1);
  const xSpan = Math.max(0.1, maxX - minX);
  const ySpan = Math.max(1, maxY - minY);

  const sx = (x: number) => (maxX === minX ? padLeft + plotW / 2 : padLeft + ((x - minX) / xSpan) * plotW);
  const sy = (y: number) => padTop + plotH - ((y - minY) / ySpan) * plotH;
  const firstValidX = Math.min(...drawableRows.map((row) => dateXAxis ? row.point_time_ms : row.real_age_chart));
  const hasLeadingGap = firstValidX > minX;

  const xTicks = dateXAxis ? buildDateTicks(chartRows, W < 450 ? 3 : 6) : buildTicks(minX, maxX, W < 450 ? 3 : 6);
  const yTicks = buildTicks(minY, maxY, 6);

  const awSeries = chartRows.map((r) => ({
    x: sx(dateXAxis ? r.point_time_ms : r.real_age_chart),
    y: hasValidAwPoint(r) ? sy(r.aw_age_at_point as number) : null,
    sourceTimeMs: r.point_time_ms,
    ageDifference: (r.aw_age_at_point ?? r.real_age_chart) - r.real_age_chart,
  }));

  const awLineSegments = awSeries
    .map((point, index) => ({ point, index }))
    .filter((item) => typeof item.point.y === "number" && Number.isFinite(item.point.y))
    .flatMap((item, validIndex, validItems) => {
      const next = validItems[validIndex + 1];
      if (!next) return [];
      const hiddenRowsBetween = chartRows.slice(item.index + 1, next.index).some((row) => !hasValidAwPoint(row));
      const wideGap = Math.abs(next.point.sourceTimeMs - item.point.sourceTimeMs) > expectedGapMs(view);
      return [
        {
          x1: item.point.x,
          y1: item.point.y as number,
          x2: next.point.x,
          y2: next.point.y as number,
          dashed: hiddenRowsBetween || wideGap,
          startDifference: item.point.ageDifference,
          endDifference: next.point.ageDifference,
        },
      ];
    });
  const hasDashedAwSegments = awLineSegments.some((segment) => segment.dashed);

  const realAgeLineSegments = chartRows.slice(1).map((row, index) => {
    const previous = chartRows[index];
    return {
      x1: sx(dateXAxis ? previous.point_time_ms : previous.real_age_chart),
      y1: sy(previous.real_age_chart),
      x2: sx(dateXAxis ? row.point_time_ms : row.real_age_chart),
      y2: sy(row.real_age_chart),
    };
  });

  return (
    <>
      <p className="mt-3 text-sm font-semibold">Poslední vyhodnocený AW věk v grafu · {drawableRows.at(-1)?.aw_age_at_point?.toLocaleString("cs-CZ",{maximumFractionDigits:1}) ?? "—"}</p>
      <svg ref={plotRef} viewBox={`0 0 ${W} ${H}`} className="mt-4 h-auto w-full" role="img" aria-label="Tvůj AW věk v čase">
        <SeasonalChartBackground x={padLeft} y={padTop} width={plotW} height={plotH} split />
        {yTicks.map((t) => (
          <line key={`grid-y-${t}`} x1={padLeft} y1={sy(t)} x2={padLeft + plotW} y2={sy(t)} stroke="var(--aw-chart-grid)" strokeWidth={1} />
        ))}

        {xTicks.map((t) => {
          const x = sx(t);
          return <line key={`grid-x-${t}`} x1={x} y1={padTop} x2={x} y2={padTop + plotH} stroke="var(--aw-chart-grid-soft)" strokeWidth={1} />;
        })}

        <line x1={padLeft} y1={padTop + plotH} x2={padLeft + plotW} y2={padTop + plotH} stroke="var(--aw-chart-axis)" />
        <line x1={padLeft} y1={padTop} x2={padLeft} y2={padTop + plotH} stroke="var(--aw-chart-axis)" />

        {realAgeLineSegments.map((segment, index) => (
          <line
            key={`real-age-line-${index}`}
            x1={segment.x1}
            y1={segment.y1}
            x2={segment.x2}
            y2={segment.y2}
            stroke="var(--aw-chart-reference)"
            strokeWidth={1.5}
            className="aw-chart-age-reference"
          />
        ))}

        {yTicks.map((t) => (
          <g key={`y-tick-${t}`}>
            <line x1={padLeft - 6} y1={sy(t)} x2={padLeft} y2={sy(t)} stroke="var(--aw-chart-axis)" />
            <text x={padLeft - 10} y={sy(t) + 4} textAnchor="end" fontSize="12" fill="var(--aw-chart-label)">
              {t}
            </text>
          </g>
        ))}

        {xTicks.map((t) => {
          const x = sx(t);
          return (
            <g key={`x-tick-${t}`}>
              <line x1={x} y1={padTop + plotH} x2={x} y2={padTop + plotH + 6} stroke="var(--aw-chart-axis)" />
              <text x={x} y={padTop + plotH + 20} textAnchor="middle" fontSize="12" fill="var(--aw-chart-label)">
                {dateXAxis ? formatDateTick(t, view) : fmt1(t)}
              </text>
            </g>
          );
        })}

        <text x={padLeft + plotW / 2} y={H - 10} textAnchor="middle" fontSize="12" fill="var(--aw-chart-label)">
          {dateXAxis ? "Datum" : "Věk (roky)"}
        </text>

        <text transform={`translate(16 ${padTop + plotH / 2}) rotate(-90)`} textAnchor="middle" fontSize="12" fill="var(--aw-chart-label)">
          AW věk
        </text>

        {hasLeadingGap ? (
          <line
            x1={padLeft}
            x2={sx(firstValidX)}
            y1={padTop + plotH - 8}
            y2={padTop + plotH - 8}
            stroke="var(--aw-chart-label)"
            strokeWidth="2.5"
            strokeDasharray="7 6"
          >
            <title>{LEADING_GAP_TEXT}</title>
          </line>
        ) : null}

        <defs>
          {awLineSegments.map((segment, index) => {
            const { startDifference, endDifference } = segment;
            const neutralOffset = startDifference / (startDifference - endDifference);
            return <linearGradient key={index} id={`${gradientId}-${index}`} gradientUnits="userSpaceOnUse"
              x1={segment.x1} y1={segment.y1} x2={segment.x2} y2={segment.y2} colorInterpolation="sRGB">
              <stop offset={0} stopColor={trajectoryPointColor(startDifference)} />
              {startDifference * endDifference < 0 && <stop offset={neutralOffset} stopColor="var(--aw-chart-neutral)" />}
              <stop offset={1} stopColor={trajectoryPointColor(endDifference)} />
            </linearGradient>;
          })}
        </defs>
        {awLineSegments.map((segment, index) => (
          <line
            key={`aw-line-${index}`}
            x1={segment.x1}
            y1={segment.y1}
            x2={segment.x2}
            y2={segment.y2}
            stroke={`url(#${gradientId}-${index}) var(--aw-chart-series)`}
            className="aw-chart-trajectory-line"
            strokeWidth="2.5"
            strokeDasharray={segment.dashed ? "7 6" : undefined}
            strokeLinecap="round"
            opacity={segment.dashed ? 0.7 : 1}
          >
            {segment.dashed ? <title>{MISSING_AW_VALUE_TEXT}</title> : null}
          </line>
        ))}

        {chartRows.map((r, index) => {
          const x = sx(dateXAxis ? r.point_time_ms : r.real_age_chart);
          const yAw = hasValidAwPoint(r) ? sy(r.aw_age_at_point as number) : null;
          const appearance = ageAppearanceText(r.real_age_chart, r.aw_age_at_point);
          const pointDate = formatPointDate(r.point_date);

          return (
            <g key={`${r.point_date}-${index}`}>
              <title>
                {hasValidAwPoint(r)
                  ? `Věk v tomto období ${fmt1(r.real_age_chart)} • AW věk k ${pointDate}: ${fmt1(r.aw_age_at_point)} • ${appearance}${usesDailySnapshots ? "" : ` • Zahrnuté fotky: ${r.images_used}`}`
                  : `${pointDate} • ${MISSING_AW_VALUE_TEXT}`}
              </title>

              {typeof yAw === "number" ? (
                <circle
                  cx={x}
                  cy={yAw}
                  r={5}
                  fill={trajectoryPointColor((r.aw_age_at_point ?? r.real_age_chart) - r.real_age_chart)}
                  className="aw-chart-trajectory-point cursor-pointer"
                  onClick={() => setSelectedRow(r)}
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      <details className="my-3 text-sm"><summary className="cursor-pointer py-3 font-semibold text-emerald-700">Zobrazit jako tabulku</summary><div className="max-h-64 overflow-auto"><table className="w-full text-left tabular-nums"><thead><tr><th>Datum</th><th>Skutečný věk</th><th>AW věk</th></tr></thead><tbody>{chartRows.map((r,i) => <tr key={i}><td>{new Date(r.point_date).toLocaleDateString("cs-CZ")}</td><td>{r.real_age_chart.toLocaleString("cs-CZ",{maximumFractionDigits:1})}</td><td>{hasValidAwPoint(r) ? r.aw_age_at_point?.toLocaleString("cs-CZ",{maximumFractionDigits:1}) : "—"}</td></tr>)}</tbody></table></div></details>

      <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
        <div className="inline-flex items-center gap-2">
          <svg viewBox="0 0 32 8" className="h-2 w-8 shrink-0" aria-hidden="true">
            <line x1="1" y1="4" x2="31" y2="4" stroke="var(--aw-chart-reference)" strokeWidth={2} className="aw-chart-age-reference" />
          </svg>
          <span>Skutečný věk</span>
        </div>
        <div className="inline-flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--aw-chart-series)]" />
          <span>AW věk k datu bodu</span>
        </div>
        {hasLeadingGap ? (
          <div className="inline-flex items-center gap-2">
            <svg viewBox="0 0 32 8" className="h-2 w-8 shrink-0" aria-hidden="true">
              <line x1="1" y1="4" x2="31" y2="4" stroke="var(--aw-chart-label)" strokeWidth="2.5" strokeDasharray="7 6" />
            </svg>
            <span>{LEADING_GAP_TEXT}</span>
          </div>
        ) : null}
        {hasDashedAwSegments ? (
          <div className="inline-flex items-center gap-2">
            <svg viewBox="0 0 32 8" className="h-2 w-8" aria-hidden="true">
              <line x1="1" y1="4" x2="31" y2="4" stroke="var(--aw-chart-series)" strokeWidth="2.5" strokeDasharray="6 5" strokeLinecap="round" opacity="0.7" />
            </svg>
            <span>{MISSING_AW_VALUE_TEXT}</span>
          </div>
        ) : null}
      </div>
    {selectedRow ? (
      <PointDialog
        title={`AW věk k ${formatPointDate(selectedRow.point_date)}`}
        description={usesHistoricalWindows
          ? "Bod vychází z vyhodnocených fotek za pět let před tímto datem podle nastavení grafu."
          : usesDailySnapshots ? "Hodnota uložená v denním přehledu." : "Výsledek jedné fotky pořízené v tento den."}
        onClose={() => setSelectedRow(null)}
      >
          <div className="grid grid-cols-2 gap-3">
            <MiniStat label="Věk v tomto období" value={`${fmt1(selectedRow.real_age_chart)} let`} />
            <MiniStat label="AW věk" value={`${fmt1(selectedRow.aw_age_at_point)} let`} />
          </div>
          {!usesDailySnapshots ? (
            <p className="mt-3 text-sm text-slate-600">Zahrnuté fotky: <strong>{selectedRow.images_used}</strong></p>
          ) : null}

          <div className="mt-4 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {ageAppearanceText(selectedRow.real_age_chart, selectedRow.aw_age_at_point)}
          </div>

          {usesHistoricalWindows ? (
            <AwAgePointPhotos key={JSON.stringify([selectedRow.point_date, tagKey, includeExperimental])}
              date={selectedRow.point_date} tags={activeTags} includeExperimental={includeExperimental} />
          ) : selectedRow.image_id ? (
            <Link href={`/profile/photos/${selectedRow.image_id}`} className="mt-4 inline-block font-semibold text-emerald-800 hover:underline">
              Otevřít detail fotky
            </Link>
          ) : (
            <p className="mt-3 text-sm text-slate-600">U denního záznamu se ukládá výsledný AW věk. Seznam tehdy započtených fotek není k dispozici.</p>
          )}
      </PointDialog>
    ) : null}
    </>
  );
}

function PointDialog({ title, description, onClose, children }: {
  title: string;
  description: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const titleId = useId();

  return (
    <dialog
      ref={(dialog) => { if (dialog && !dialog.open) dialog.showModal(); }}
      aria-labelledby={titleId}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-slate-900/50"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <header className="flex shrink-0 items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div>
            <h2 id={titleId} className="text-base font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 text-xs text-slate-500">{description}</p>
          </div>
          <CloseButton onClick={onClose} label="Zavřít" />
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
      </div>
    </dialog>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="aw-measure">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-sm font-semibold text-slate-900">{value}</div>
    </div>
  );
}

