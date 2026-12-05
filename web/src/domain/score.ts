import type { ForecastDay, Resort, ResortLive, SnowDay } from "./types";

export type FactorKey = "fresh" | "depth" | "quality" | "wind" | "weather" | "travel";
export type Weights = Record<FactorKey, number>;

export const FACTOR_LABELS: Record<FactorKey, string> = {
  fresh: "新雪",
  depth: "積雪",
  quality: "雪質",
  wind: "風",
  weather: "天気",
  travel: "移動",
};

export const PRESETS: { id: string; name: string; weights: Weights }[] = [
  { id: "balanced", name: "バランス", weights: { fresh: 35, depth: 20, quality: 15, wind: 10, weather: 5, travel: 15 } },
  { id: "powder", name: "パウダー優先", weights: { fresh: 50, depth: 15, quality: 20, wind: 5, weather: 0, travel: 10 } },
  { id: "near", name: "近場優先", weights: { fresh: 20, depth: 15, quality: 10, wind: 10, weather: 5, travel: 40 } },
];

// Thresholds where a factor reaches full marks or zero.
const FRESH_FULL_CM = 30;
const DEPTH_FULL_CM = 100;
const QUALITY_FULL_BASE_MAX_C = 0;
const QUALITY_ZERO_BASE_MAX_C = 6;
const RAIN_PENALTY_MM = 1;
const GUST_FULL_MS = 10;
const GUST_ZERO_MS = 25;
const GUST_ZERO_MS_GONDOLA = 20;
const DRIVE_FULL_MIN = 120;
const DRIVE_ZERO_MIN = 300;

export interface FactorScore {
  key: FactorKey;
  points: number;
  max: number;
  detail: string;
}

export interface ResortScore {
  total: number;
  factors: FactorScore[];
  operating: boolean;
  status: string | null;
  depthCm: number | null;
  depthChangeCm: number | null;
  freshCm: number | null;
  driveMinutes: number | null;
  day: ForecastDay | null;
  snowQuality: string | null;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** 1 at `full`, 0 at `zero`, linear in between. Works in either direction. */
export function ramp(value: number, full: number, zero: number): number {
  return clamp01((zero - value) / (zero - full));
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isOperating(status: string | null): boolean {
  return status !== null && status.includes("滑走");
}

function latestReported(snow: SnowDay[]): SnowDay | null {
  for (let i = snow.length - 1; i >= 0; i--) {
    if (snow[i].snow_depth_cm !== null) return snow[i];
  }
  return null;
}

/** Depth change between the latest reported day and the day before it. */
function depthChange(snow: SnowDay[]): number | null {
  const latest = latestReported(snow);
  if (!latest) return null;
  const previous = snow.find((day) => day.date === addDays(latest.date, -1));
  if (!previous || previous.snow_depth_cm === null) return null;
  return latest.snow_depth_cm! - previous.snow_depth_cm;
}

export function weatherFactor(code: number | null): number {
  if (code === null) return 0.5;
  if (code <= 3) return 1;
  if (code === 45 || code === 48) return 0.6;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 0.7;
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 0.1;
  return 0.3;
}

export function scoreResort(
  resort: Resort,
  live: ResortLive | undefined,
  targetDate: string,
  today: string,
  originId: string,
  weights: Weights,
): ResortScore {
  const snow = live?.snow ?? [];
  const forecast = live?.forecast ?? [];
  const day = forecast.find((d) => d.date === targetDate) ?? null;
  const dayBefore = forecast.find((d) => d.date === addDays(targetDate, -1)) ?? null;

  const latest = latestReported(snow);
  const depthCm = latest?.snow_depth_cm ?? null;
  const depthChangeCm = depthChange(snow);
  const status = snow.length ? snow[snow.length - 1].status : null;
  const driveMinutes = resort.drive_minutes[originId] ?? null;

  // New snow for the target day: forecast snowfall of the day before plus the day itself.
  // For today, the reported depth gain is used when it is larger than the model's figure.
  let freshCm: number | null = null;
  if (day || dayBefore) freshCm = (dayBefore?.snowfall_cm ?? 0) + (day?.snowfall_cm ?? 0);
  if (targetDate === today && depthChangeCm !== null && depthChangeCm > (freshCm ?? 0)) freshCm = depthChangeCm;

  const factors: FactorScore[] = [];
  const add = (key: FactorKey, ratio: number, detail: string) =>
    factors.push({ key, points: weights[key] * clamp01(ratio), max: weights[key], detail });

  add(
    "fresh",
    freshCm === null ? 0 : freshCm / FRESH_FULL_CM,
    freshCm === null ? "予報なし" : `前日〜当日 ${Math.round(freshCm)}cm（${FRESH_FULL_CM}cmで満点）`,
  );
  add(
    "depth",
    depthCm === null ? 0 : depthCm / DEPTH_FULL_CM,
    depthCm === null ? "積雪の報告なし" : `${depthCm}cm（${DEPTH_FULL_CM}cmで満点）`,
  );

  if (day?.base_temp_max_c == null) {
    add("quality", 0, "予報なし");
  } else {
    const rainy = (day.base_rain_mm ?? 0) >= RAIN_PENALTY_MM;
    const ratio = ramp(day.base_temp_max_c, QUALITY_FULL_BASE_MAX_C, QUALITY_ZERO_BASE_MAX_C) * (rainy ? 0.5 : 1);
    add("quality", ratio, `ベース最高 ${day.base_temp_max_c.toFixed(0)}℃${rainy ? "、雨の予報" : ""}`);
  }

  if (day?.gust_max_ms == null) {
    add("wind", 0, "予報なし");
  } else {
    const zero = resort.has_gondola ? GUST_ZERO_MS_GONDOLA : GUST_ZERO_MS;
    add(
      "wind",
      ramp(day.gust_max_ms, GUST_FULL_MS, zero),
      `山頂の最大瞬間 ${day.gust_max_ms.toFixed(0)}m/s${resort.has_gondola ? "（ゴンドラあり）" : ""}`,
    );
  }

  add("weather", day ? weatherFactor(day.weather_code) : 0, day ? weatherLabel(day.weather_code) : "予報なし");
  add(
    "travel",
    driveMinutes === null ? 0 : ramp(driveMinutes, DRIVE_FULL_MIN, DRIVE_ZERO_MIN),
    driveMinutes === null ? "車移動の対象外" : `車で ${formatMinutes(driveMinutes)}`,
  );

  return {
    total: Math.round(factors.reduce((sum, factor) => sum + factor.points, 0)),
    factors,
    operating: isOperating(status),
    status,
    depthCm,
    depthChangeCm,
    freshCm,
    driveMinutes,
    day,
    snowQuality: latest?.snow_quality ?? null,
  };
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours}時間${rest ? `${rest}分` : ""}` : `${rest}分`;
}

export function weatherLabel(code: number | null): string {
  if (code === null) return "不明";
  if (code === 0) return "快晴";
  if (code <= 2) return "晴れ";
  if (code === 3) return "曇り";
  if (code === 45 || code === 48) return "霧";
  if (code >= 51 && code <= 57) return "霧雨";
  if (code >= 61 && code <= 67) return "雨";
  if (code >= 71 && code <= 77) return "雪";
  if (code >= 80 && code <= 82) return "にわか雨";
  if (code === 85 || code === 86) return "にわか雪";
  if (code >= 95) return "雷雨";
  return "不明";
}

export function weatherIcon(code: number | null): string {
  if (code === null) return "・";
  if (code <= 2) return "☀️";
  if (code === 3) return "☁️";
  if (code === 45 || code === 48) return "🌫️";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "❄️";
  if (code >= 95) return "⛈️";
  return "🌧️";
}
