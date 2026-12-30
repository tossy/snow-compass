import { describe, expect, it } from "vitest";
import { snowLine, snowLineText } from "./snowline";
import type { ForecastDay } from "./types";

const RESORT = { peak_m: 1800, base_m: 800 };

function day(values: Partial<ForecastDay>): ForecastDay {
  return {
    date: "2026-12-31",
    snowfall_cm: 0,
    rain_mm: 0,
    temp_max_c: null,
    temp_min_c: null,
    wind_max_ms: null,
    gust_max_ms: null,
    weather_code: null,
    base_temp_max_c: null,
    base_temp_min_c: null,
    base_rain_mm: 0,
    mid_snowfall_cm: 0,
    mid_rain_mm: 0,
    base_snowfall_cm: 0,
    ...values,
  };
}

describe("snowLine", () => {
  it("is dry when hardly anything falls", () => {
    expect(snowLine(RESORT, day({ snowfall_cm: 0.3 }))).toEqual({ kind: "dry" });
  });

  it("is all snow when it snows down to the base", () => {
    expect(snowLine(RESORT, day({ snowfall_cm: 10, mid_snowfall_cm: 9, base_snowfall_cm: 7 }))).toEqual({ kind: "all-snow" });
  });

  it("is all rain when it rains at the summit", () => {
    expect(snowLine(RESORT, day({ rain_mm: 8, mid_rain_mm: 9, base_rain_mm: 10 }))).toEqual({ kind: "all-rain" });
  });

  it("puts the line between snow halfway up and rain at the base", () => {
    // Halfway up (1300 m): all snow. Base (800 m): all rain. Half and half in the middle.
    const line = snowLine(RESORT, day({ snowfall_cm: 7, mid_snowfall_cm: 7, base_rain_mm: 10 }));
    expect(line).toEqual({ kind: "line", elevationM: 1050 });
  });

  it("puts the line between the summit and halfway up", () => {
    // Summit: all snow (share 1). Halfway up: 7 cm = 10 mm water with 30 mm rain (share 0.25).
    const line = snowLine(RESORT, day({ snowfall_cm: 7, mid_snowfall_cm: 7, mid_rain_mm: 30, base_rain_mm: 40 }));
    expect(line).toEqual({ kind: "line", elevationM: 1450 });
  });

  it("skips an elevation that stays dry", () => {
    const line = snowLine(RESORT, day({ snowfall_cm: 7, base_rain_mm: 10 }));
    expect(line).toEqual({ kind: "line", elevationM: 1300 });
  });

  it("is unknown without the forecast below the summit", () => {
    const old = day({ snowfall_cm: 7, mid_snowfall_cm: undefined, mid_rain_mm: undefined, base_snowfall_cm: undefined });
    expect(snowLine(RESORT, old)).toBeNull();
    expect(snowLine({ peak_m: null, base_m: 800 }, day({ snowfall_cm: 7 }))).toBeNull();
  });
});

describe("snowLineText", () => {
  it("says nothing for dry or unknown days", () => {
    expect(snowLineText(null)).toBeNull();
    expect(snowLineText({ kind: "dry" })).toBeNull();
  });

  it("names the elevation", () => {
    expect(snowLineText({ kind: "line", elevationM: 1050 })).toBe("約1,050m から上が雪、下は雨");
  });
});
