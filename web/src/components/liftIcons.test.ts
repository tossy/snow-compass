import { describe, expect, it } from "vitest";
import { carrierOf, iconName } from "./liftIcons";

const chair = (name: string | null, seats?: number | null) => carrierOf({ type: "chair_lift", name, seats });

describe("carrierOf", () => {
  it("reads the seats of a chairlift from its name", () => {
    expect(chair("パノラマペア")).toEqual({ kind: "chair", seats: 2 });
    expect(chair("かぐら第4ロマンスリフト")).toEqual({ kind: "chair", seats: 2 });
    expect(chair("名木山第3トリプルリフトA線")).toEqual({ kind: "chair", seats: 3 });
    expect(chair("アルペンクワッドリフト")).toEqual({ kind: "chair", seats: 4 });
    expect(chair("黒姫第１クワトロ")).toEqual({ kind: "chair", seats: 4 });
  });

  it("prefers the seat count of the data over the name", () => {
    expect(chair("ペアリフト", 4)).toEqual({ kind: "chair", seats: 4 });
  });

  it("draws an empty chair when the size is unknown", () => {
    expect(chair("かぐら第1高速リフト")).toEqual({ kind: "chair", seats: 0 });
    expect(chair(null)).toEqual({ kind: "chair", seats: 0 });
  });

  it("tells cabins and drag lifts apart", () => {
    expect(carrierOf({ type: "gondola", name: "八方ゴンドラ" })).toEqual({ kind: "gondola" });
    expect(carrierOf({ type: "cable_car", name: null })).toEqual({ kind: "ropeway" });
    expect(carrierOf({ type: "t-bar", name: null })).toEqual({ kind: "drag" });
  });

  it("has no sign for moving carpets and zip lines", () => {
    expect(carrierOf({ type: "magic_carpet", name: null })).toBeNull();
    expect(carrierOf({ type: "zip_line", name: null })).toBeNull();
  });
});

describe("iconName", () => {
  it("names one image per carrier", () => {
    expect(iconName({ kind: "chair", seats: 4 })).toBe("lift-chair-4");
    expect(iconName({ kind: "gondola" })).toBe("lift-gondola");
  });
});
