import type { LiftType, Resort, RoadInfo, RoadInfoLink } from "./types";

const LIFT_LABELS: [LiftType, string][] = [
  ["gondola", "ゴンドラ"],
  ["ropeway", "ロープウェイ"],
  ["quad", "クワッド"],
  ["triple", "トリプル"],
  ["double", "ペア"],
  ["single", "シングル"],
];

export interface LiftCount {
  type: LiftType;
  label: string;
  count: number;
}

/** The lift types the resort has, largest carriers first. Empty when no count is known. */
export function liftList(lifts: Resort["lifts"]): LiftCount[] {
  return LIFT_LABELS.map(([type, label]) => ({ type, label, count: lifts?.[type] ?? 0 })).filter((lift) => lift.count > 0);
}

/** "ゴンドラ1・クワッド2・ペア5（計8基）", or null when no lift count is known. */
export function liftSummary(lifts: Resort["lifts"]): string | null {
  const list = liftList(lifts);
  if (list.length === 0) return null;
  const total = list.reduce((sum, lift) => sum + lift.count, 0);
  return `${list.map((lift) => `${lift.label}${lift.count}`).join("・")}（計${total}基）`;
}

/** Courses per level, estimated from the course count and the level percentages. */
export function courseCounts(resort: Resort): { beginner: number; intermediate: number; advanced: number } | null {
  const { course_count: count, beginner_pct: b, intermediate_pct: i, advanced_pct: a } = resort;
  if (count == null || b == null || i == null || a == null) return null;
  const of = (pct: number) => Math.round((count * pct) / 100);
  return { beginner: of(b), intermediate: of(i), advanced: of(a) };
}

export function routeUrl(resort: Resort): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${resort.lat},${resort.lon}`;
}

/** Google Maps search for places to stay around the resort. */
export function lodgingUrl(resort: Resort): string {
  return `https://www.google.com/maps/search/${encodeURIComponent("宿泊施設")}/@${resort.lat},${resort.lon},13z`;
}

export function roadInfoLinks(roadInfo: RoadInfo | null, prefecture: string): RoadInfoLink[] {
  if (!roadInfo) return [];
  return [...(roadInfo.prefectures[prefecture] ?? []), ...roadInfo.default];
}
