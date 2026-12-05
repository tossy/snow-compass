import { describe, expect, it } from "vitest";
import { PRESETS, addDays, isOperating, ramp, scoreResort, weatherFactor } from "./score";
import type { ForecastDay, Resort, ResortLive } from "./types";

const TODAY = "2026-12-05";
const WEIGHTS = PRESETS[0].weights;

const resort = (over: Partial<Resort> = {}): Resort => ({
  id: "test",
  name_ja: "テスト",
  name_en: "Test",
  prefecture: "新潟県",
  lat: 0,
  lon: 0,
  peak_m: 1800,
  base_m: 600,
  course_count: 10,
  max_slope_deg: 30,
  longest_run_m: 3000,
  beginner_pct: 30,
  intermediate_pct: 40,
  advanced_pct: 30,
  ungroomed_pct: 20,
  has_gondola: false,
  day_ticket_jpy: null,
  powder_pick: false,
  official_url: null,
  surfsnow_url: "",
  drive_minutes: { setagaya: 120 },
  ...over,
});

const forecastDay = (date: string, over: Partial<ForecastDay> = {}): ForecastDay => ({
  date,
  snowfall_cm: 0,
  rain_mm: 0,
  temp_max_c: -5,
  temp_min_c: -10,
  wind_max_ms: 3,
  gust_max_ms: 5,
  weather_code: 0,
  base_temp_max_c: -1,
  base_temp_min_c: -6,
  base_rain_mm: 0,
  ...over,
});

const live = (over: Partial<ResortLive> = {}): ResortLive => ({
  snow: [
    { date: "2026-12-04", snow_depth_cm: 90, snow_quality: "乾雪", status: "全面滑走可" },
    { date: "2026-12-05", snow_depth_cm: 100, snow_quality: "パウダースノー", status: "全面滑走可" },
  ],
  forecast: [forecastDay("2026-12-04"), forecastDay("2026-12-05"), forecastDay("2026-12-06")],
  ...over,
});

describe("helpers", () => {
  it("ramp is linear between full and zero", () => {
    expect(ramp(120, 120, 300)).toBe(1);
    expect(ramp(210, 120, 300)).toBe(0.5);
    expect(ramp(400, 120, 300)).toBe(0);
  });
  it("addDays crosses month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
  it("only statuses that mention riding count as operating", () => {
    expect(isOperating("一部滑走可")).toBe(true);
    expect(isOperating("オープン前")).toBe(false);
    expect(isOperating(null)).toBe(false);
  });
  it("rain scores far below clear sky", () => {
    expect(weatherFactor(0)).toBe(1);
    expect(weatherFactor(63)).toBe(0.1);
  });
});

describe("scoreResort", () => {
  it("gives 100 minus the fresh snow share on a perfect day without new snow", () => {
    const score = scoreResort(resort(), live({ snow: live().snow!.map((d) => ({ ...d, snow_depth_cm: 100 })) }), TODAY, TODAY, "setagaya", WEIGHTS);
    expect(score.total).toBe(100 - WEIGHTS.fresh);
    expect(score.operating).toBe(true);
  });

  it("uses the reported depth gain for today when it beats the model", () => {
    const score = scoreResort(resort(), live(), TODAY, TODAY, "setagaya", WEIGHTS);
    expect(score.freshCm).toBe(10);
    expect(score.depthChangeCm).toBe(10);
  });

  it("uses forecast snowfall of the day before and the day itself for future days", () => {
    const forecast = [forecastDay("2026-12-05", { snowfall_cm: 12 }), forecastDay("2026-12-06", { snowfall_cm: 18 })];
    const score = scoreResort(resort(), live({ forecast }), "2026-12-06", TODAY, "setagaya", WEIGHTS);
    expect(score.freshCm).toBe(30);
    expect(score.factors.find((f) => f.key === "fresh")!.points).toBe(WEIGHTS.fresh);
  });

  it("scores missing data as zero instead of failing", () => {
    const score = scoreResort(resort({ drive_minutes: {} }), undefined, TODAY, TODAY, "setagaya", WEIGHTS);
    expect(score.total).toBe(0);
    expect(score.operating).toBe(false);
    expect(score.depthCm).toBeNull();
  });

  it("penalises gusts harder when the resort depends on a gondola", () => {
    const forecast = [forecastDay(TODAY, { gust_max_ms: 20 })];
    const wind = (hasGondola: boolean) =>
      scoreResort(resort({ has_gondola: hasGondola }), live({ forecast }), TODAY, TODAY, "setagaya", WEIGHTS).factors.find(
        (f) => f.key === "wind",
      )!.points;
    expect(wind(true)).toBe(0);
    expect(wind(false)).toBeGreaterThan(0);
  });

  it("halves snow quality when rain is forecast at the base", () => {
    const quality = (rain: number) =>
      scoreResort(resort(), live({ forecast: [forecastDay(TODAY, { base_rain_mm: rain })] }), TODAY, TODAY, "setagaya", WEIGHTS).factors.find(
        (f) => f.key === "quality",
      )!.points;
    expect(quality(3)).toBe(quality(0) / 2);
  });
});
