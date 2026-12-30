import { FACTOR_LABELS, PRESETS, addDays, scoreResort } from "./score";
import { snowLine } from "./snowline";
import type { Latest, Origin, Resort } from "./types";

export const API_DAY_COUNT = 7;

/** Query string that opens the app on the same date, origin and preset, with one resort expanded. */
export function appQuery(date: string, originId: string, presetId: string, resortId?: string): string {
  const params = new URLSearchParams({ date, origin: originId, preset: presetId });
  if (resortId) params.set("resort", resortId);
  return `?${params}`;
}

/**
 * The ranking the app shows for one date, origin and preset, as plain data.
 * Operating resorts come first by score; the rest follow with `rank: null`.
 */
export function buildRanking(resorts: Resort[], latest: Latest, date: string, originId: string, presetId: string) {
  const preset = PRESETS.find((item) => item.id === presetId);
  if (!preset) throw new Error(`unknown preset: ${presetId}`);

  const scored = resorts
    .map((resort) => ({
      resort,
      score: scoreResort(resort, latest.resorts[resort.id], date, latest.today, originId, preset.weights),
    }))
    .sort((a, b) => Number(b.score.operating) - Number(a.score.operating) || b.score.total - a.score.total);

  let rank = 0;
  return {
    date,
    origin: originId,
    preset: presetId,
    report_date: latest.today,
    generated_at: latest.generated_at,
    resorts: scored.map(({ resort, score }) => ({
      rank: score.operating ? ++rank : null,
      id: resort.id,
      name_ja: resort.name_ja,
      name_en: resort.name_en,
      prefecture: resort.prefecture,
      score: score.total,
      operating: score.operating,
      status: score.status,
      snow_depth_cm: score.depthCm,
      snow_depth_change_cm: score.depthChangeCm,
      fresh_snow_cm: score.freshCm === null ? null : Math.round(score.freshCm * 10) / 10,
      snow_quality: score.snowQuality,
      drive_minutes: score.driveMinutes,
      day_ticket_jpy: resort.day_ticket_jpy,
      forecast: score.day,
      // Where rain turns to snow that day; null without a forecast at three elevations.
      snow_line: score.day ? snowLine(resort, score.day) : null,
      factors: score.factors.map((factor) => ({
        key: factor.key,
        label: FACTOR_LABELS[factor.key],
        points: Math.round(factor.points * 10) / 10,
        max: factor.max,
        detail: factor.detail,
      })),
      app_path: appQuery(date, originId, presetId, resort.id),
    })),
  };
}

/** Index of the static API: which dates, origins and presets have a ranking file. */
export function buildIndex(origins: Origin[], latest: Latest, today: string) {
  return {
    generated_at: latest.generated_at,
    report_date: latest.today,
    dates: Array.from({ length: API_DAY_COUNT }, (_, offset) => addDays(today, offset)),
    origins: origins.map(({ id, name }) => ({ id, name })),
    presets: PRESETS.map(({ id, name, weights }) => ({ id, name, weights })),
    ranking_path: "ranking/{date}/{origin}/{preset}.json",
    scoring_doc: "scoring.md",
    master: { resorts: "../master/resorts.json", road_info: "../master/road_info.json" },
  };
}
