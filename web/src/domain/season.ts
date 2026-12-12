const SEASON_START_MONTH = 9;

/** "2026-2027" for any date from September 2026 to August 2027. Matches the collector. */
export function seasonOf(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const start = month >= SEASON_START_MONTH ? year : year - 1;
  return `${start}-${start + 1}`;
}

/** Today's date in Japan as "YYYY-MM-DD", whatever the device's time zone. */
export function todayInJapan(now: Date = new Date()): string {
  return now.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" });
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86_400_000);
}

/** A round axis maximum at or above `value`, with at least `floor`. */
export function niceMax(value: number, floor = 50): number {
  const target = Math.max(value, floor);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * magnitude >= target) return step * magnitude;
  }
  return 10 * magnitude;
}
