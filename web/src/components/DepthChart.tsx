import { useEffect, useMemo, useRef, useState } from "react";
import { addDays } from "../domain/score";
import { daysBetween, niceMax } from "../domain/season";

export interface DepthSeries {
  id: string;
  name: string;
  /** ISO date -> depth in cm */
  values: Record<string, number>;
}

interface Props {
  series: DepthSeries[];
  /** Last date on the x axis. */
  endDate: string;
}

const HEIGHT = 200;
const MARGIN = { top: 12, bottom: 24, left: 34 };
const LABEL_WIDTH = 76;
const MIN_LABEL_GAP = 13;
const MIN_SPAN_DAYS = 13;
const Y_TICKS = 4;
export const SERIES_COLORS = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

const monthDay = (isoDate: string) => `${Number(isoDate.slice(5, 7))}/${Number(isoDate.slice(8, 10))}`;

/** End labels have little room: drop the generic suffix, then truncate. */
function shortName(name: string): string {
  const base = name.replace(/スキー場$/, "");
  return base.length > 6 ? `${base.slice(0, 5)}…` : base;
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Season snow depth as lines. Up to three series; one axis; hover shows the values of a day. */
export function DepthChart({ series, endDate }: Props) {
  const [ref, width] = useWidth();
  const [hoverDay, setHoverDay] = useState<number | null>(null);
  const multi = series.length > 1;

  const layout = useMemo(() => {
    const dates = series.flatMap((s) => Object.keys(s.values)).sort();
    if (dates.length === 0) return null;
    let start = dates[0];
    if (daysBetween(start, endDate) < MIN_SPAN_DAYS) start = addDays(endDate, -MIN_SPAN_DAYS);
    const span = daysBetween(start, endDate);
    const yMax = niceMax(Math.max(...series.flatMap((s) => Object.values(s.values))));
    return { start, span, yMax };
  }, [series, endDate]);

  if (!layout) return <p className="chart-empty">積雪の記録がまだありません。</p>;

  const { start, span, yMax } = layout;
  const right = multi ? LABEL_WIDTH : 12;
  const plotWidth = Math.max(width - MARGIN.left - right, 10);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (day: number) => MARGIN.left + (day / span) * plotWidth;
  const y = (value: number) => MARGIN.top + (1 - value / yMax) * plotHeight;

  const lines = series.map((s, index) => {
    const points = Object.entries(s.values)
      .map(([date, value]) => ({ day: daysBetween(start, date), value }))
      .filter((point) => point.day >= 0 && point.day <= span)
      .sort((a, b) => a.day - b.day);
    return { ...s, color: SERIES_COLORS[index % SERIES_COLORS.length], points };
  });

  // End labels, pushed apart so that names never overlap.
  const labels = lines
    .filter((line) => line.points.length > 0)
    .map((line) => ({ line, y: y(line.points[line.points.length - 1].value) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + MIN_LABEL_GAP);

  const xTickCount = Math.min(span, Math.max(2, Math.floor(plotWidth / 70)));
  const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) => Math.round((i / xTickCount) * span));

  const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const day = Math.round(((event.clientX - bounds.left - MARGIN.left) / plotWidth) * span);
    setHoverDay(Math.min(span, Math.max(0, day)));
  };

  const hoverDate = hoverDay === null ? null : addDays(start, hoverDay);
  const hoverRows = hoverDate === null ? [] : lines.map((line) => ({ line, value: line.values[hoverDate] }));
  const tooltipLeft = hoverDay === null ? 0 : Math.min(Math.max(x(hoverDay) + 8, 0), Math.max(width - 150, 0));

  return (
    <div className="chart" ref={ref}>
      {multi && (
        <ul className="legend">
          {lines.map((line) => (
            <li key={line.id}>
              <span className="swatch" style={{ background: line.color }} />
              {line.name}
            </li>
          ))}
        </ul>
      )}
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`積雪深の推移（cm）: ${series.map((s) => s.name).join("、")}`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHoverDay(null)}
        >
          {Array.from({ length: Y_TICKS + 1 }, (_, i) => (yMax / Y_TICKS) * i).map((tick) => (
            <g key={tick}>
              <line className={tick === 0 ? "axis" : "grid"} x1={MARGIN.left} x2={MARGIN.left + plotWidth} y1={y(tick)} y2={y(tick)} />
              <text className="tick" x={MARGIN.left - 6} y={y(tick)} textAnchor="end" dominantBaseline="middle">
                {tick}
              </text>
            </g>
          ))}
          {xTicks.map((day) => (
            <text key={day} className="tick" x={x(day)} y={HEIGHT - 6} textAnchor="middle">
              {monthDay(addDays(start, day))}
            </text>
          ))}

          {hoverDay !== null && <line className="crosshair" x1={x(hoverDay)} x2={x(hoverDay)} y1={MARGIN.top} y2={MARGIN.top + plotHeight} />}

          {lines.map((line) => (
            <g key={line.id}>
              <polyline
                fill="none"
                stroke={line.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={line.points.map((point) => `${x(point.day)},${y(point.value)}`).join(" ")}
              />
              {line.points.length === 1 && <circle cx={x(line.points[0].day)} cy={y(line.points[0].value)} r={4} fill={line.color} />}
            </g>
          ))}

          {hoverRows.map(
            ({ line, value }) =>
              value !== undefined && (
                <circle key={line.id} className="hover-dot" cx={x(hoverDay!)} cy={y(value)} r={4} fill={line.color} />
              ),
          )}

          {multi &&
            labels.map(({ line, y: labelY }) => (
              <text key={line.id} className="end-label" x={MARGIN.left + plotWidth + 6} y={labelY} dominantBaseline="middle">
                {shortName(line.name)}
              </text>
            ))}
        </svg>
      )}
      {hoverDate !== null && (
        <div className="tooltip" style={{ left: tooltipLeft }}>
          <strong>{monthDay(hoverDate)}</strong>
          {hoverRows.map(({ line, value }) => (
            <div key={line.id}>
              <span className="swatch" style={{ background: line.color }} />
              {multi && <span className="tooltip-name">{line.name}</span>}
              <span className="tooltip-value">{value === undefined ? "報告なし" : `${value}cm`}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
