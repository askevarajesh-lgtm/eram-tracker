"use client";

import { useId, useState } from "react";

export type BarSeries = {
  name: string;
  color: string;
  values: number[];
};

const AXIS_STYLE = {
  fontSize: 10,
  fill: "var(--muted)",
  fontFamily: "var(--mono)",
} as const;

export function InteractiveBarChart({
  labels,
  series,
  height = 190,
}: {
  labels: string[];
  series: BarSeries[];
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const w = Math.max(520, labels.length * 46);
  const padL = 32;
  const padR = 12;
  const padT = 24;
  const padB = 28;
  const innerW = w - padL - padR;
  const innerH = height - padT - padB;
  const bw = innerW / Math.max(1, labels.length);

  const maxRaw = Math.max(
    1,
    ...labels.map((_, k) => Math.max(0, ...series.map((s) => s.values[k] || 0)))
  );
  const step = maxRaw > 12 ? 5 : maxRaw > 6 ? 2 : 1;
  const niceMax = Math.ceil(maxRaw / step) * step;
  const ticks = niceMax >= 4 ? [0, 0.5, 1] : [0, 1];

  return (
    <div className="rep-chart-box">
      <div style={{ overflowX: "auto" }}>
        <svg
          viewBox={`0 0 ${w} ${height}`}
          style={{ width: "100%", minWidth: Math.min(w, 480), height: "auto", display: "block" }}
          role="img"
          aria-label={series.map((s) => s.name).join(", ")}
        >
          {ticks.map((t) => {
            const y = padT + innerH - t * innerH;
            return (
              <g key={t}>
                <line
                  x1={padL}
                  x2={w - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--line)"
                  strokeDasharray={t === 0 ? undefined : "3 3"}
                />
                <text x={padL - 7} y={y + 3.5} textAnchor="end" {...AXIS_STYLE}>
                  {Math.round(niceMax * t)}
                </text>
              </g>
            );
          })}

          {labels.map((lbl, k) => {
            const x = padL + k * bw;
            const isHovered = hover === k;
            const groupW = bw * 0.72;
            const barW = Math.max(4, groupW / Math.max(1, series.length));
            const startX = x + (bw - groupW) / 2;

            return (
              <g
                key={`${lbl}-${k}`}
                onMouseEnter={() => setHover(k)}
                onMouseLeave={() => setHover(null)}
                style={{ cursor: "pointer" }}
              >
                <rect
                  x={x + 2}
                  y={padT - 6}
                  width={Math.max(1, bw - 4)}
                  height={innerH + 10}
                  rx={6}
                  fill={isHovered ? "var(--sunk)" : "transparent"}
                  opacity={isHovered ? 0.85 : 0}
                />

                {series.map((s, j) => {
                  const val = s.values[k] || 0;
                  const barH = val > 0 ? Math.max(4, (val / niceMax) * innerH) : 0;
                  const bx = startX + j * barW + 1;
                  const by = padT + innerH - barH;
                  return (
                    <g key={s.name}>
                      {val > 0 && (
                        <>
                          <rect
                            x={bx}
                            y={by}
                            width={Math.max(2, barW - 3)}
                            height={barH}
                            rx={3}
                            fill={s.color}
                            opacity={hover === null || isHovered ? 0.95 : 0.45}
                            style={{ transition: "opacity 0.15s ease" }}
                          />
                          <text
                            x={bx + (barW - 3) / 2}
                            y={by - 5}
                            textAnchor="middle"
                            fontSize={10}
                            fontWeight={isHovered ? 700 : 600}
                            fill="var(--fg)"
                            fontFamily="var(--mono)"
                          >
                            {val}
                          </text>
                        </>
                      )}
                    </g>
                  );
                })}

                <text
                  x={x + bw / 2}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={isHovered ? 700 : 500}
                  fill={isHovered ? "var(--fg)" : "var(--muted)"}
                  fontFamily="var(--mono)"
                >
                  {lbl}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {hover !== null && labels[hover] !== undefined && (
        <div className="rep-tooltip">
          <div className="rep-tooltip-title">{labels[hover]}</div>
          {series.map((s) => (
            <div key={s.name} className="rep-tooltip-row">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--muted)" }}>
                <span className="rep-legend-dot" style={{ background: s.color }} />
                {s.name}
              </span>
              <strong style={{ fontFamily: "var(--mono)", color: "var(--fg)" }}>
                {s.values[hover] ?? 0}
              </strong>
            </div>
          ))}
        </div>
      )}

      <div className="rep-legend" style={{ marginTop: 8 }}>
        {series.map((s) => (
          <span key={s.name} className="rep-legend-item">
            <span className="rep-legend-dot" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}

export function InteractiveAreaChart({
  labels,
  values,
  seriesLabel = "Open items",
  color = "var(--accent)",
  height = 190,
}: {
  labels: string[];
  values: number[];
  seriesLabel?: string;
  color?: string;
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const gradId = useId();
  const w = Math.max(520, labels.length * 46);
  const padL = 32;
  const padR = 16;
  const padT = 24;
  const padB = 28;
  const innerW = w - padL - padR;
  const innerH = height - padT - padB;
  const stepX = labels.length > 1 ? innerW / (labels.length - 1) : innerW;

  const maxVal = Math.max(2, ...values);
  const ticks = maxVal >= 4 ? [0, 0.5, 1] : [0, 1];

  const pts = values.map((v, i) => ({
    x: padL + i * stepX,
    y: padT + innerH - (v / maxVal) * innerH,
    v,
    label: labels[i] ?? "",
  }));

  const lineD = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");
  const areaD =
    pts.length > 0
      ? `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
      : "";

  const last = pts[pts.length - 1];

  return (
    <div className="rep-chart-box">
      <div style={{ overflowX: "auto" }}>
        <svg
          viewBox={`0 0 ${w} ${height}`}
          style={{ width: "100%", minWidth: Math.min(w, 480), height: "auto", display: "block" }}
          role="img"
          aria-label={seriesLabel}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {ticks.map((t) => {
            const y = padT + innerH - t * innerH;
            return (
              <g key={t}>
                <line
                  x1={padL}
                  x2={w - padR}
                  y1={y}
                  y2={y}
                  stroke="var(--line)"
                  strokeDasharray={t === 0 ? undefined : "3 3"}
                />
                <text x={padL - 7} y={y + 3.5} textAnchor="end" {...AXIS_STYLE}>
                  {Math.round(maxVal * t)}
                </text>
              </g>
            );
          })}

          {pts.length > 1 && (
            <>
              <path d={areaD} fill={`url(#${gradId})`} />
              <path
                d={lineD}
                fill="none"
                stroke={color}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {pts.map((p, i) => {
            const isHovered = hover === i;
            const isLast = i === pts.length - 1;
            return (
              <g
                key={`${p.label}-${i}`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                style={{ cursor: "pointer" }}
              >
                <rect x={p.x - 16} y={padT - 4} width={32} height={innerH + 24} fill="transparent" />
                {isHovered && (
                  <line
                    x1={p.x}
                    y1={padT}
                    x2={p.x}
                    y2={padT + innerH}
                    stroke="var(--line2)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isHovered ? 5.5 : isLast ? 4.5 : 3}
                  fill="var(--surface)"
                  stroke={color}
                  strokeWidth={isHovered || isLast ? 2.5 : 2}
                />
                <text
                  x={p.x}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={isHovered ? 700 : 500}
                  fill={isHovered ? "var(--fg)" : "var(--muted)"}
                  fontFamily="var(--mono)"
                >
                  {p.label}
                </text>
              </g>
            );
          })}

          {last && hover === null && (
            <text
              x={last.x}
              y={last.y - 10}
              textAnchor="end"
              fontSize={11}
              fontWeight={700}
              fill={color}
              fontFamily="var(--mono)"
            >
              {last.v}
            </text>
          )}
        </svg>
      </div>

      {hover !== null && pts[hover] && (
        <div className="rep-tooltip">
          <div className="rep-tooltip-title">{pts[hover].label}</div>
          <div className="rep-tooltip-row">
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--muted)" }}>
              <span className="rep-legend-dot" style={{ background: color }} />
              {seriesLabel}
            </span>
            <strong style={{ fontFamily: "var(--mono)", color: "var(--fg)" }}>{pts[hover].v}</strong>
          </div>
        </div>
      )}
    </div>
  );
}

export type DonutSlice = {
  label: string;
  value: number;
  color: string;
};

export function DonutChart({
  slices,
  centerValue,
  centerLabel,
  size = 148,
}: {
  slices: DonutSlice[];
  centerValue: string | number;
  centerLabel: string;
  size?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const total = slices.reduce((acc, s) => acc + s.value, 0);
  const r = 52;
  const cx = 70;
  const cy = 70;
  const circ = 2 * Math.PI * r;

  let offset = 0;
  const segments = slices
    .filter((s) => s.value > 0)
    .map((s, idx) => {
      const frac = total > 0 ? s.value / total : 0;
      const len = frac * circ;
      const seg = { ...s, len, offset, idx };
      offset += len;
      return seg;
    });

  const active = hoverIdx !== null ? segments.find((s) => s.idx === hoverIdx) : null;

  return (
    <svg width={size} height={size} viewBox="0 0 140 140" style={{ flexShrink: 0 }} role="img" aria-label={centerLabel}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="var(--sunk)" strokeWidth="16" />
      {segments.map((seg) => (
        <circle
          key={seg.label}
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={seg.color}
          strokeWidth={hoverIdx === seg.idx ? 19 : 16}
          strokeDasharray={`${Math.max(0, seg.len - 1.5)} ${circ}`}
          strokeDashoffset={-seg.offset}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{ cursor: "pointer", transition: "stroke-width 0.15s ease" }}
          onMouseEnter={() => setHoverIdx(seg.idx)}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <title>{`${seg.label}: ${seg.value}`}</title>
        </circle>
      ))}
      <text x={cx} y={cy - 2} textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--fg)" fontFamily="var(--display)">
        {active ? active.value : centerValue}
      </text>
      <text x={cx} y={cy + 15} textAnchor="middle" fontSize="10.5" fill="var(--muted)">
        {active ? active.label : centerLabel}
      </text>
    </svg>
  );
}

export function ProgressRing({
  percent,
  color = "var(--accent)",
  size = 78,
  label,
}: {
  percent: number;
  color?: string;
  size?: number;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 30;
  const circ = 2 * Math.PI * r;
  const dash = (clamped / 100) * circ;

  return (
    <svg width={size} height={size} viewBox="0 0 76 76" style={{ flexShrink: 0 }} role="img" aria-label={label ?? `${clamped}%`}>
      <circle cx="38" cy="38" r={r} fill="none" stroke="var(--line)" strokeWidth="7" />
      <circle
        cx="38"
        cy="38"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="7"
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        transform="rotate(-90 38 38)"
      />
      <text x="38" y="42" textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--fg)" fontFamily="var(--mono)">
        {clamped}%
      </text>
    </svg>
  );
}
