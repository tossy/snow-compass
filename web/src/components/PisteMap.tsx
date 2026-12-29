import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import type { PisteData, Resort } from "../domain/types";

interface Props {
  resort: Resort;
}

// Colours of Japanese piste maps. They sit on a light map in both colour schemes.
const DIFFICULTIES: { key: string; name: string; color: string; match: string[] }[] = [
  { key: "easy", name: "初級", color: "#2f9e5e", match: ["novice", "easy"] },
  { key: "intermediate", name: "中級", color: "#d9483b", match: ["intermediate"] },
  { key: "advanced", name: "上級", color: "#1d2730", match: ["advanced", "expert"] },
  { key: "freeride", name: "非圧雪・不明", color: "#b8860b", match: [] },
];
const LIFT_COLOR = "#5b6670";
/** Opacity factor for runs and lifts of neighbouring resorts. */
const NEIGHBOUR_FADE = 0.35;
const LIFT_NAMES: Record<string, string> = {
  gondola: "ゴンドラ",
  cable_car: "ロープウェイ",
  chair_lift: "チェアリフト",
  mixed_lift: "混合リフト",
  "t-bar": "Tバー",
  "j-bar": "Jバー",
  platter: "プラッター",
  drag_lift: "ロープトウ",
  rope_tow: "ロープトウ",
  magic_carpet: "動く歩道",
};

const colorOf = (difficulty: string | null | undefined) =>
  (DIFFICULTIES.find((level) => level.match.includes(difficulty ?? "")) ?? DIFFICULTIES[3]).color;

type State = { status: "loading" } | { status: "error" } | { status: "ready"; data: PisteData };

/** Runs and lifts around a resort on a map. Loaded only when the map is opened. */
export default function PisteMap({ resort }: Props) {
  const container = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    fetch(`${import.meta.env.BASE_URL}data/pistes/${resort.id}.json`, { cache: "no-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<PisteData>;
      })
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch(() => !cancelled && setState({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, [resort.id]);

  useEffect(() => {
    if (state.status !== "ready" || !container.current) return;
    const { pistes, lifts } = state.data;
    const map = L.map(container.current, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 17,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    // The view frames this resort's own runs; the neighbours' are drawn faint around them.
    const bounds = L.latLngBounds([[resort.lat, resort.lon]]);
    // Wide slopes first, so that lines stay visible on top of them.
    for (const piste of [...pistes].sort((a, b) => Number(b.area) - Number(a.area))) {
      const color = colorOf(piste.difficulty);
      const fade = piste.own ? 1 : NEIGHBOUR_FADE;
      const layer = piste.area
        ? L.polygon(piste.line, { color, weight: 1, opacity: fade, fillColor: color, fillOpacity: 0.25 * fade })
        : L.polyline(piste.line, { color, weight: piste.own ? 3 : 2, opacity: 0.9 * fade });
      if (piste.name) layer.bindPopup(piste.name);
      layer.addTo(map);
      if (piste.own) bounds.extend(layer.getBounds());
    }
    for (const lift of lifts) {
      const layer = L.polyline(lift.line, { color: LIFT_COLOR, weight: 2, dashArray: "6 5", opacity: lift.own ? 1 : NEIGHBOUR_FADE });
      layer.bindPopup([lift.name, LIFT_NAMES[lift.type] ?? lift.type].filter(Boolean).join("・"));
      layer.addTo(map);
      if (lift.own) bounds.extend(layer.getBounds());
    }
    L.circleMarker([resort.lat, resort.lon], { radius: 6, color: "#ffffff", weight: 2, fillColor: "#1479c9", fillOpacity: 1 })
      .bindTooltip(resort.name_ja)
      .addTo(map);
    map.fitBounds(bounds, { padding: [16, 16], maxZoom: 15 });
    return () => {
      map.remove();
    };
  }, [state, resort]);

  if (state.status === "loading") return <p className="note">コース地図を読み込み中…</p>;
  if (state.status === "error") return <p className="note">コース地図を読み込めませんでした。</p>;

  return (
    <>
      <div className="piste-map" ref={container} />
      <ul className="legend piste-legend">
        {DIFFICULTIES.map((level) => (
          <li key={level.key}>
            <span className="swatch line" style={{ background: level.color }} />
            {level.name}
          </li>
        ))}
        <li>
          <span className="swatch line dashed" style={{ color: LIFT_COLOR }} />
          リフト
        </li>
      </ul>
      <p className="note">
        {state.data.area_name
          ? "薄い線は隣のゲレンデ。"
          : `半径${state.data.radius_m / 1000}km 以内のコースとリフト。隣のゲレンデと区別できていません。`}
        線をタップで名前。出典: OpenStreetMap
      </p>
    </>
  );
}
