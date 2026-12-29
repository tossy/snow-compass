import { addDays } from "./score";
import { daysBetween } from "./season";
import type { ForecastDay, SeasonSnowfall } from "./types";

const SNOW_SEASON_START_MONTH = 11;
/** A ratio against less than this much normal snowfall says nothing (early November). */
const MIN_NORMAL_CM = 10;

/** Days since 1 November of the snowfall season, or null when the date is outside the curve. */
export function snowSeasonOffset(isoDate: string, seasonDays: number): number | null {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const startYear = month >= SNOW_SEASON_START_MONTH ? year : year - 1;
  const offset = daysBetween(`${startYear}-11-01`, isoDate);
  return offset >= 0 && offset < seasonDays ? offset : null;
}

export interface VsNormal {
  totalCm: number;
  normalCm: number;
  /** 1 = a normal season so far */
  ratio: number;
  from: string;
  to: string;
}

/** This season's snowfall so far against the normal amount up to the same day. */
export function vsNormal(curve: number[] | undefined, season: SeasonSnowfall | null | undefined): VsNormal | null {
  if (!curve || !season) return null;
  const offset = snowSeasonOffset(season.to, curve.length);
  if (offset === null) return null;
  const normalCm = curve[offset];
  if (normalCm < MIN_NORMAL_CM) return null;
  return { totalCm: season.total_cm, normalCm, ratio: season.total_cm / normalCm, from: season.from, to: season.to };
}

/** Snowfall that normally falls from `fromIso` to `toIso`, both included. Null outside the season. */
export function normalBetween(curve: number[] | undefined, fromIso: string, toIso: string): number | null {
  if (!curve) return null;
  const from = snowSeasonOffset(fromIso, curve.length);
  const to = snowSeasonOffset(toIso, curve.length);
  if (from === null || to === null || to < from) return null;
  return curve[to] - (from > 0 ? curve[from - 1] : 0);
}

export interface SnowOutlook {
  days: { date: string; cm: number | null }[];
  /** Sum of the days that have a forecast; null when none has. */
  totalCm: number | null;
}

/** Forecast snowfall for `count` days from `today`. Days without a forecast are null. */
export function snowOutlook(forecast: ForecastDay[] | null | undefined, today: string, count: number): SnowOutlook {
  const days = Array.from({ length: count }, (_, offset) => {
    const date = addDays(today, offset);
    return { date, cm: forecast?.find((day) => day.date === date)?.snowfall_cm ?? null };
  });
  const known = days.filter((day) => day.cm !== null);
  return { days, totalCm: known.length ? known.reduce((sum, day) => sum + day.cm!, 0) : null };
}
