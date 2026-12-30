import type { LiftLine } from "../domain/types";

/** What rides on a lift: drawn as a small sign at the middle of its line. */
export type Carrier = { kind: "chair"; seats: number } | { kind: "gondola" } | { kind: "ropeway" } | { kind: "drag" };

// Japanese lift names usually say how many people a chair takes.
const SEATS_IN_NAME: [number, RegExp][] = [
  [1, /シングル|1人|１人|一人/],
  [2, /ペア|ロマンス|ダブル|2人|２人|二人/],
  [3, /トリプル|3人|３人|三人/],
  [4, /クワッド|クワット|クワトロ|クアッド|フォー|4人|４人|四人/],
  [6, /シックス|6人|６人|六人/],
];
const MAX_SEATS = 6;

/** The carrier of a lift, or null for lifts without one worth a sign (moving carpets, zip lines). */
export function carrierOf(lift: Pick<LiftLine, "type" | "name" | "seats">): Carrier | null {
  switch (lift.type) {
    case "gondola":
    case "mixed_lift":
      return { kind: "gondola" };
    case "cable_car":
      return { kind: "ropeway" };
    case "chair_lift": {
      const named = SEATS_IN_NAME.find(([, pattern]) => pattern.test(lift.name ?? ""))?.[0];
      // 0: a chairlift of unknown size, drawn as an empty chair.
      return { kind: "chair", seats: Math.min(lift.seats ?? named ?? 0, MAX_SEATS) };
    }
    case "t-bar":
    case "j-bar":
    case "platter":
    case "drag_lift":
    case "rope_tow":
      return { kind: "drag" };
    default:
      return null;
  }
}

/** Name of the map image for a carrier. */
export const iconName = (carrier: Carrier) => (carrier.kind === "chair" ? `lift-chair-${carrier.seats}` : `lift-${carrier.kind}`);

/** Every carrier the map may need an image for. */
export const ALL_CARRIERS: Carrier[] = [
  ...Array.from({ length: MAX_SEATS + 1 }, (_, seats): Carrier => ({ kind: "chair", seats })),
  { kind: "gondola" },
  { kind: "ropeway" },
  { kind: "drag" },
];

const HEIGHT = 20;
const PERSON_WIDTH = 6;

/** Draw the sign: a white plate with a dark pictogram. `ratio` is the device pixel ratio of the image. */
export function drawCarrier(carrier: Carrier, color: string, ratio = 2): ImageData {
  const people = carrier.kind === "chair" ? carrier.seats : 0;
  const width = carrier.kind === "chair" ? 10 + Math.max(people, 2) * PERSON_WIDTH : carrier.kind === "ropeway" ? 28 : 22;
  const canvas = document.createElement("canvas");
  canvas.width = width * ratio;
  canvas.height = HEIGHT * ratio;
  const c = canvas.getContext("2d")!;
  c.scale(ratio, ratio);

  // Plate
  c.fillStyle = "#ffffff";
  c.strokeStyle = color;
  c.lineWidth = 1.5;
  c.beginPath();
  c.roundRect(1, 1, width - 2, HEIGHT - 2, 5);
  c.fill();
  c.stroke();

  c.fillStyle = color;
  c.lineCap = "round";
  const middle = width / 2;
  if (carrier.kind === "chair") {
    // Hanger and seat
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(middle, 2.5);
    c.lineTo(middle, 5);
    c.moveTo(4.5, 15.5);
    c.lineTo(width - 4.5, 15.5);
    c.stroke();
    if (people === 0) {
      // Empty chair: back rest and seat only
      c.beginPath();
      c.moveTo(5, 6);
      c.lineTo(5, 15.5);
      c.moveTo(width - 5, 6);
      c.lineTo(width - 5, 15.5);
      c.moveTo(5, 6);
      c.lineTo(width - 5, 6);
      c.stroke();
    }
    const first = middle - ((people - 1) * PERSON_WIDTH) / 2;
    for (let i = 0; i < people; i++) {
      const x = first + i * PERSON_WIDTH;
      c.beginPath();
      c.arc(x, 7, 1.9, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.roundRect(x - 2.1, 9.6, 4.2, 5, 1.2);
      c.fill();
    }
  } else if (carrier.kind === "drag") {
    // T-bar
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(middle, 3.5);
    c.lineTo(middle, 13);
    c.moveTo(middle - 5, 13);
    c.lineTo(middle + 5, 13);
    c.stroke();
  } else {
    // Cabin under a rope; the ropeway cabin is the bigger one
    const cabin = carrier.kind === "ropeway" ? 18 : 12;
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(4, 4.5);
    c.lineTo(width - 4, 4.5);
    c.moveTo(middle, 4.5);
    c.lineTo(middle, 7.5);
    c.stroke();
    c.beginPath();
    c.roundRect(middle - cabin / 2, 7.5, cabin, 9, 2);
    c.fill();
    c.fillStyle = "#ffffff";
    const windows = carrier.kind === "ropeway" ? 3 : 2;
    const pane = (cabin - 3 - (windows - 1) * 1.5) / windows;
    for (let i = 0; i < windows; i++) c.fillRect(middle - cabin / 2 + 1.5 + i * (pane + 1.5), 9.3, pane, 3.2);
  }
  return c.getImageData(0, 0, canvas.width, canvas.height);
}
