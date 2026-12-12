import { describe, expect, it } from "vitest";
import { daysBetween, niceMax, seasonOf, todayInJapan } from "./season";

describe("season helpers", () => {
  it("assigns dates to the season that starts in September", () => {
    expect(seasonOf("2026-12-05")).toBe("2026-2027");
    expect(seasonOf("2027-04-30")).toBe("2026-2027");
    expect(seasonOf("2027-09-01")).toBe("2027-2028");
  });
  it("takes today's date in Japan, not in UTC", () => {
    expect(todayInJapan(new Date("2026-12-07T22:30:00Z"))).toBe("2026-12-08");
    expect(todayInJapan(new Date("2026-12-08T14:59:00Z"))).toBe("2026-12-08");
  });
  it("counts days across a year end", () => {
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
  });
  it("rounds an axis maximum up to a readable number", () => {
    expect(niceMax(0)).toBe(50);
    expect(niceMax(130)).toBe(200);
    expect(niceMax(240)).toBe(250);
    expect(niceMax(310)).toBe(500);
  });
});
