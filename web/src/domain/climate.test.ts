import { describe, expect, it } from "vitest";
import { normalBetween, snowOutlook, snowSeasonOffset, vsNormal } from "./climate";
import type { ForecastDay } from "./types";

// 10 cm every day from 1 November: cumulative 10, 20, 30, ...
const curve = Array.from({ length: 212 }, (_, i) => (i + 1) * 10);

describe("snowSeasonOffset", () => {
  it("counts days from 1 November across the new year", () => {
    expect(snowSeasonOffset("2026-11-01", 212)).toBe(0);
    expect(snowSeasonOffset("2026-12-29", 212)).toBe(58);
    expect(snowSeasonOffset("2027-01-01", 212)).toBe(61);
  });

  it("is null outside the season", () => {
    expect(snowSeasonOffset("2026-10-31", 212)).toBeNull();
    expect(snowSeasonOffset("2027-07-01", 212)).toBeNull();
  });
});

describe("vsNormal", () => {
  it("compares the season total with the normal up to the same day", () => {
    const result = vsNormal(curve, { from: "2026-11-01", to: "2026-11-10", total_cm: 150 });
    expect(result?.normalCm).toBe(100);
    expect(result?.ratio).toBe(1.5);
  });

  it("is null without data or when the normal is too small to compare", () => {
    expect(vsNormal(undefined, { from: "2026-11-01", to: "2026-11-10", total_cm: 150 })).toBeNull();
    expect(vsNormal(curve, null)).toBeNull();
    expect(vsNormal([1, 2, 3], { from: "2026-11-01", to: "2026-11-02", total_cm: 5 })).toBeNull();
  });
});

describe("normalBetween", () => {
  it("returns the normal snowfall of a date range, both ends included", () => {
    expect(normalBetween(curve, "2026-11-01", "2026-11-07")).toBe(70);
    expect(normalBetween(curve, "2026-12-29", "2027-01-04")).toBe(70);
  });

  it("is null outside the season", () => {
    expect(normalBetween(curve, "2026-10-30", "2026-11-05")).toBeNull();
  });
});

describe("snowOutlook", () => {
  const day = (date: string, snowfall_cm: number | null) => ({ date, snowfall_cm }) as ForecastDay;

  it("sums the forecast days and keeps missing days as null", () => {
    const outlook = snowOutlook([day("2026-12-29", 5), day("2026-12-30", 12.5)], "2026-12-29", 3);
    expect(outlook.days.map((d) => d.cm)).toEqual([5, 12.5, null]);
    expect(outlook.totalCm).toBe(17.5);
  });

  it("has no total without any forecast", () => {
    expect(snowOutlook(null, "2026-12-29", 3).totalCm).toBeNull();
  });
});
