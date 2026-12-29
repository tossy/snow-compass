import { describe, expect, it } from "vitest";
import { appQuery, buildIndex, buildRanking } from "./api";
import { courseCounts, liftSummary, roadInfoLinks } from "./facilities";
import type { Latest, Resort, SnowDay } from "./types";

const TODAY = "2026-12-05";

const resort = (id: string, over: Partial<Resort> = {}): Resort => ({
  id,
  name_ja: id,
  name_en: id,
  prefecture: "新潟県",
  lat: 37,
  lon: 138,
  peak_m: 1800,
  base_m: 600,
  course_count: 20,
  max_slope_deg: 30,
  longest_run_m: 3000,
  beginner_pct: 30,
  intermediate_pct: 45,
  advanced_pct: 25,
  ungroomed_pct: 20,
  has_gondola: false,
  day_ticket_jpy: 6000,
  powder_pick: false,
  official_url: null,
  surfsnow_url: "",
  drive_minutes: { setagaya: 120 },
  ...over,
});

const snow = (depth: number, status: string): SnowDay[] => [
  { date: TODAY, snow_depth_cm: depth, snow_quality: null, status },
];

const latest: Latest = {
  generated_at: "2026-12-05T07:00:00+09:00",
  today: TODAY,
  errors: [],
  resorts: {
    shallow: { snow: snow(40, "一部滑走可"), forecast: null },
    deep: { snow: snow(200, "全面滑走可"), forecast: null },
    closed: { snow: snow(300, "オープン前"), forecast: null },
  },
};

describe("buildRanking", () => {
  const ranking = buildRanking([resort("shallow"), resort("closed"), resort("deep")], latest, TODAY, "setagaya", "balanced");

  it("puts operating resorts first by score and leaves closed ones unranked", () => {
    expect(ranking.resorts.map((r) => [r.id, r.rank])).toEqual([
      ["deep", 1],
      ["shallow", 2],
      ["closed", null],
    ]);
  });

  it("explains the score with factors that add up to it", () => {
    const top = ranking.resorts[0];
    expect(Math.round(top.factors.reduce((sum, factor) => sum + factor.points, 0))).toBe(top.score);
    expect(top.app_path).toBe("?date=2026-12-05&origin=setagaya&preset=balanced&resort=deep");
  });

  it("rejects an unknown preset", () => {
    expect(() => buildRanking([], latest, TODAY, "setagaya", "nope")).toThrow();
  });
});

describe("buildIndex", () => {
  it("lists seven dates from today", () => {
    const index = buildIndex([{ id: "setagaya", name: "世田谷区" }], latest, TODAY);
    expect(index.dates).toHaveLength(7);
    expect(index.dates[0]).toBe(TODAY);
    expect(index.dates[6]).toBe("2026-12-11");
  });
});

describe("appQuery", () => {
  it("leaves out the resort when none is given", () => {
    expect(appQuery(TODAY, "setagaya", "powder")).toBe("?date=2026-12-05&origin=setagaya&preset=powder");
  });
});

describe("facilities", () => {
  it("summarises lifts, skipping types the resort does not have", () => {
    expect(liftSummary({ single: 0, double: 5, quad: 2, gondola: 1 })).toBe("ゴンドラ1・クワッド2・ペア5（計8基）");
    expect(liftSummary({})).toBeNull();
    expect(liftSummary(undefined)).toBeNull();
  });

  it("estimates courses per level from the percentages", () => {
    expect(courseCounts(resort("a"))).toEqual({ beginner: 6, intermediate: 9, advanced: 5 });
    expect(courseCounts(resort("a", { course_count: null }))).toBeNull();
  });

  it("lists local road sites before the nationwide ones", () => {
    const info = { default: [{ name: "全国", url: "a" }], prefectures: { 北海道: [{ name: "道内", url: "b" }] } };
    expect(roadInfoLinks(info, "北海道").map((link) => link.name)).toEqual(["道内", "全国"]);
    expect(roadInfoLinks(info, "長野県").map((link) => link.name)).toEqual(["全国"]);
    expect(roadInfoLinks(null, "長野県")).toEqual([]);
  });
});
