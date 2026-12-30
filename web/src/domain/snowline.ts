import type { ForecastDay, Resort } from "./types";

/**
 * Where the day's precipitation turns from rain to snow.
 * - `dry`: too little precipitation to say
 * - `all-snow`: snow down to the base
 * - `all-rain`: rain up to the summit
 * - `line`: snow above `elevationM`, rain below
 */
export type SnowLine = { kind: "dry" } | { kind: "all-snow" } | { kind: "all-rain" } | { kind: "line"; elevationM: number };

/** Open-Meteo counts 7 cm of snow per 10 mm of water. */
const SNOW_CM_PER_WATER_MM = 0.7;
/** Less precipitation than this at an elevation says nothing about rain or snow there. */
const MIN_PRECIPITATION_MM = 1;
/** The line is where half of the precipitation falls as snow. */
const HALF = 0.5;
const ROUND_TO_M = 50;

/** Share of the precipitation that falls as snow, or null when there is too little or no data. */
function snowShare(snowfallCm: number | null | undefined, rainMm: number | null | undefined): number | null {
  if (snowfallCm == null || rainMm == null) return null;
  const snowWater = snowfallCm / SNOW_CM_PER_WATER_MM;
  const total = snowWater + rainMm;
  return total < MIN_PRECIPITATION_MM ? null : snowWater / total;
}

/**
 * The snow line of one forecast day, from the rain and snow at the summit, halfway up and
 * the base. Null when the elevations or the forecast at two of the three are unknown.
 */
export function snowLine(resort: Pick<Resort, "peak_m" | "base_m">, day: ForecastDay): SnowLine | null {
  if (resort.peak_m == null || resort.base_m == null) return null;
  const all = [
    { elevationM: resort.peak_m, snowfall: day.snowfall_cm, rain: day.rain_mm },
    { elevationM: (resort.peak_m + resort.base_m) / 2, snowfall: day.mid_snowfall_cm, rain: day.mid_rain_mm },
    { elevationM: resort.base_m, snowfall: day.base_snowfall_cm, rain: day.base_rain_mm },
  ];
  if (all.filter((band) => band.snowfall != null && band.rain != null).length < 2) return null;

  // Top to bottom, only the elevations with enough precipitation to judge.
  const bands = all
    .map((band) => ({ elevationM: band.elevationM, share: snowShare(band.snowfall, band.rain) }))
    .filter((band): band is { elevationM: number; share: number } => band.share !== null);
  if (bands.length === 0) return { kind: "dry" };
  if (bands[bands.length - 1].share >= HALF && bands.every((band) => band.share >= HALF)) return { kind: "all-snow" };
  if (bands[0].share < HALF) return { kind: "all-rain" };

  // The first step down the mountain where snow gives way to rain.
  const lower = bands.findIndex((band) => band.share < HALF);
  const [above, below] = [bands[lower - 1], bands[lower]];
  const elevationM = below.elevationM + ((HALF - below.share) / (above.share - below.share)) * (above.elevationM - below.elevationM);
  return { kind: "line", elevationM: Math.round(elevationM / ROUND_TO_M) * ROUND_TO_M };
}

/** One short Japanese phrase for a snow line, or null when there is nothing to say. */
export function snowLineText(line: SnowLine | null): string | null {
  if (!line || line.kind === "dry") return null;
  if (line.kind === "all-snow") return "ふもとまで雪";
  if (line.kind === "all-rain") return "山頂まで雨";
  return `約${line.elevationM.toLocaleString("ja-JP")}m から上が雪、下は雨`;
}
