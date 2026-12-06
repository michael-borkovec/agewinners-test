/**
 * Shared seasonal plot artwork for the light and dark AW charts.
 */
"use client";

import { useId } from "react";

export default function SeasonalChartBackground({ x, y, width, height, split = false }: {
  x: number;
  y: number;
  width: number;
  height: number;
  split?: boolean;
}) {
  const id = useId().replace(/:/g, "");
  const image = "/ui/charts/aw-photo-seasons.jpg";
  const halfWidth = Math.min(width / 2, height * 724 / 1086);

  return <g aria-hidden="true" pointerEvents="none">
    <rect x={x} y={y} width={width} height={height} fill="var(--aw-chart-plot)" />
    <g className="aw-season-light">
      {split ? <>
        <svg x={x} y={y} width={halfWidth} height={height} viewBox="0 0 724 1086" preserveAspectRatio="xMinYMid meet" overflow="hidden">
          <image href={image} width={1448} height={1086} />
        </svg>
        <svg x={x + width - halfWidth} y={y} width={halfWidth} height={height} viewBox="724 0 724 1086" preserveAspectRatio="xMaxYMid meet" overflow="hidden">
          <image href={image} width={1448} height={1086} />
        </svg>
      </> : <image href={image} x={x} y={y} width={width} height={height} />}
    </g>
    <g className="aw-season-dark">
      <defs>
        <filter id={id + "-leaves"} colorInterpolationFilters="sRGB">
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncR type="linear" slope="-1.95" intercept="1.92" />
            <feFuncG type="linear" slope="-1.95" intercept="1.92" />
            <feFuncB type="linear" slope="-1.95" intercept="1.92" />
          </feComponentTransfer>
        </filter>
        <mask id={id + "-mask"} maskUnits="userSpaceOnUse" x={x} y={y} width={width} height={height}>
          <image href={image} x={x} y={y} width={width} height={height} preserveAspectRatio="none" filter={`url(#${id}-leaves)`} />
        </mask>
        <linearGradient id={id + "-tint"}>
          <stop offset="0%" stopColor="#c48d58" />
          <stop offset="100%" stopColor="#82ba79" />
        </linearGradient>
      </defs>
      <rect x={x} y={y} width={width} height={height} fill={`url(#${id}-tint)`} mask={`url(#${id}-mask)`} opacity={0.75} />
    </g>
  </g>;
}
