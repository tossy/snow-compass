import type * as GeoJSON from "geojson";
import maplibregl from "maplibre-gl";
import mlcontour from "maplibre-contour";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { PisteData, Resort } from "../domain/types";
import { useStoredState } from "../useStoredState";
import { ALL_CARRIERS, carrierOf, drawCarrier, iconName } from "./liftIcons";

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
const LIFT_COLOR = "#3f4a54";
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
/** Opacity factor for runs and lifts of neighbouring resorts. */
const NEIGHBOUR_FADE = 0.35;
/** Camera tilt of the 3D view, in degrees from straight down. */
const PITCH_3D = 60;
/** Heights are stretched a little so that the shape of the mountain reads at a glance. */
const EXAGGERATION = 1.4;

// Elevation tiles, no key. One download serves the terrain, the shading and the contour
// lines; the contour lines are computed on the device, in a worker.
const DEM_MAX_ZOOM = 13;
const dem = new mlcontour.DemSource({
  url: "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp",
  encoding: "terrarium",
  maxzoom: DEM_MAX_ZOOM,
  worker: true,
});
dem.setupMaplibre(maplibregl);
const DEM_SOURCE: maplibregl.RasterDEMSourceSpecification = {
  type: "raster-dem",
  tiles: [dem.sharedDemProtocolUrl],
  encoding: "terrarium",
  tileSize: 512,
  maxzoom: DEM_MAX_ZOOM,
  attribution: '<a href="https://mapterhorn.com/attribution">&copy; Mapterhorn</a>',
};
/** Height between contour lines in metres, per zoom: [thin lines, thick lines with a number]. */
const CONTOUR_STEPS = { 10: [200, 1000], 11: [100, 500], 12: [50, 250], 14: [20, 100], 15: [10, 50] };
const CONTOUR_COLOR = "#7a5c3a";
const CONTOUR_LAYERS = ["contour-lines", "contour-labels"];

// Base map: OpenStreetMap raster tiles.
const STYLE: maplibregl.StyleSpecification = {
  version: 8,
  // Letters and digits of the labels. Kanji and kana are drawn with the device's own font.
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 17,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
    // Two sources of the same tiles: MapLibre wants separate ones for terrain and hillshade.
    terrain: DEM_SOURCE,
    relief: DEM_SOURCE,
    contours: {
      type: "vector",
      tiles: [dem.contourProtocolUrl({ thresholds: CONTOUR_STEPS, contourLayer: "contours", elevationKey: "ele", levelKey: "level" })],
      maxzoom: 15,
    },
  },
  layers: [
    { id: "osm", type: "raster", source: "osm" },
    { id: "relief", type: "hillshade", source: "relief", paint: { "hillshade-exaggeration": 0.35 } },
  ],
};

const colorOf = (difficulty: string | null | undefined) =>
  (DIFFICULTIES.find((level) => level.match.includes(difficulty ?? "")) ?? DIFFICULTIES[3]).color;

/** Our files store [lat, lon]; GeoJSON wants [lon, lat]. */
const lonLat = (line: [number, number][]) => line.map(([lat, lon]) => [lon, lat]);

type Feature = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.Polygon | GeoJSON.Point>;
const LABEL_FONT = ["Noto Sans Regular"];
/** Slope below which the collector marks a stretch of a run as gentle. */
const FLAT_DEG = 5;

function toGeoJson(data: PisteData): GeoJSON.FeatureCollection {
  const features: Feature[] = [];
  for (const piste of data.pistes) {
    const properties = { kind: piste.area ? "area" : "piste", label: piste.name ?? "", name: piste.name ?? "", color: colorOf(piste.difficulty), fade: piste.own ? 1 : NEIGHBOUR_FADE };
    features.push({
      type: "Feature",
      properties,
      geometry: piste.area ? { type: "Polygon", coordinates: [lonLat(piste.line)] } : { type: "LineString", coordinates: lonLat(piste.line) },
    });
  }
  for (const lift of data.lifts) {
    const label = [lift.name, LIFT_NAMES[lift.type] ?? lift.type].filter(Boolean).join("・");
    features.push({
      type: "Feature",
      properties: { kind: "lift", label, name: lift.name ?? "", color: LIFT_COLOR, fade: lift.own ? 1 : NEIGHBOUR_FADE },
      geometry: { type: "LineString", coordinates: lonLat(lift.line) },
    });
    // A sign at the middle of the line: what rides on this lift.
    const carrier = carrierOf(lift);
    if (carrier && lift.line.length > 1) {
      const [a, b] = [lift.line[Math.floor((lift.line.length - 1) / 2)], lift.line[Math.ceil((lift.line.length - 1) / 2)]];
      const [lat, lon] = a === b ? a : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      features.push({
        type: "Feature",
        properties: { kind: "carrier", label, icon: iconName(carrier), fade: lift.own ? 1 : NEIGHBOUR_FADE },
        geometry: { type: "Point", coordinates: [lon, lat] },
      });
    }
    // Both ends of a lift: where to get on and off.
    for (const [lat, lon] of [lift.line[0], lift.line[lift.line.length - 1]]) {
      features.push({
        type: "Feature",
        properties: { kind: "station", label, color: LIFT_COLOR, fade: lift.own ? 1 : NEIGHBOUR_FADE },
        geometry: { type: "Point", coordinates: [lon, lat] },
      });
    }
  }
  // Gentle stretches of the resort's own runs: a board loses speed there.
  for (const line of data.flats ?? []) {
    features.push({ type: "Feature", properties: { kind: "flat", label: `緩斜面（${FLAT_DEG}度未満）` }, geometry: { type: "LineString", coordinates: lonLat(line) } });
  }
  return { type: "FeatureCollection", features };
}

/** Compass direction from one [lat, lon] point to another, in degrees. */
function bearing(from: [number, number], to: [number, number]): number {
  const dLon = (to[1] - from[1]) * Math.cos((from[0] * Math.PI) / 180);
  return (Math.atan2(dLon, to[0] - from[0]) * 180) / Math.PI;
}

type State = { status: "loading" } | { status: "error" } | { status: "ready"; data: PisteData };

/** Runs and lifts around a resort on a 3D terrain map. Loaded only when the map is opened. */
export default function PisteMap({ resort }: Props) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [state, setState] = useState<State>({ status: "loading" });
  const [tilted, setTilted] = useState(true);
  const [contourChoice, setContourChoice] = useStoredState("contours", "on");
  const contours = contourChoice === "on";
  const contoursNow = useRef(contours);
  contoursNow.current = contours;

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
    const { data } = state;
    const base: [number, number] = [resort.lat, resort.lon];

    // The view frames this resort's own runs and looks from the base up the mountain.
    // Runs only: a long connecting gondola (Kagura to Naeba) would zoom the view far out.
    const ownRuns = data.pistes.filter((piste) => piste.own);
    const own = (ownRuns.length ? ownRuns : data.lifts.filter((lift) => lift.own)).flatMap((feature) => feature.line);
    const bounds = new maplibregl.LngLatBounds([resort.lon, resort.lat], [resort.lon, resort.lat]);
    for (const [lat, lon] of own) bounds.extend([lon, lat]);
    const centre: [number, number] = own.length
      ? [own.reduce((sum, p) => sum + p[0], 0) / own.length, own.reduce((sum, p) => sum + p[1], 0) / own.length]
      : base;

    const instance = new maplibregl.Map({
      container: container.current,
      style: STYLE,
      bounds,
      fitBoundsOptions: { padding: 24, maxZoom: 15, pitch: PITCH_3D, bearing: bearing(base, centre) },
      maxPitch: 75,
      cooperativeGestures: true, // one finger scrolls the page, two move the map
      attributionControl: { compact: true }, // the tile sources bring their own credits
    });
    instance.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-left");
    map.current = instance;

    instance.on("load", () => {
      instance.setTerrain({ source: "terrain", exaggeration: EXAGGERATION });
      const visibility = contoursNow.current ? "visible" : "none";
      instance.addLayer({
        id: "contour-lines",
        type: "line",
        source: "contours",
        "source-layer": "contours",
        layout: { visibility },
        paint: { "line-color": CONTOUR_COLOR, "line-opacity": 0.55, "line-width": ["match", ["get", "level"], 1, 1.1, 0.5] },
      });
      instance.addLayer({
        id: "contour-labels",
        type: "symbol",
        source: "contours",
        "source-layer": "contours",
        filter: [">", ["get", "level"], 0],
        layout: {
          visibility,
          "symbol-placement": "line",
          "symbol-spacing": 200,
          "text-pitch-alignment": "viewport",
          "text-field": ["concat", ["to-string", ["get", "ele"]], "m"],
          "text-font": LABEL_FONT,
          "text-size": 11,
          "text-padding": 1,
        },
        paint: { "text-color": CONTOUR_COLOR, "text-halo-color": "#ffffff", "text-halo-width": 1.2 },
      });
      instance.addSource("pistes", { type: "geojson", data: toGeoJson(data) });
      instance.addLayer({
        id: "areas",
        type: "fill",
        source: "pistes",
        filter: ["==", ["get", "kind"], "area"],
        paint: { "fill-color": ["get", "color"], "fill-opacity": ["*", 0.25, ["get", "fade"]] },
      });
      instance.addLayer({
        id: "runs",
        type: "line",
        source: "pistes",
        filter: ["==", ["get", "kind"], "piste"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["get", "color"], "line-width": 3, "line-opacity": ["*", 0.95, ["get", "fade"]] },
      });
      instance.addLayer({
        id: "flats",
        type: "line",
        source: "pistes",
        filter: ["==", ["get", "kind"], "flat"],
        paint: { "line-color": "#ffffff", "line-width": 2, "line-dasharray": [1.5, 1.5] },
      });
      instance.addLayer({
        id: "lifts",
        type: "line",
        source: "pistes",
        filter: ["==", ["get", "kind"], "lift"],
        paint: { "line-color": ["get", "color"], "line-width": 2, "line-dasharray": [3, 2], "line-opacity": ["get", "fade"] },
      });
      instance.addLayer({
        id: "stations",
        type: "circle",
        source: "pistes",
        filter: ["==", ["get", "kind"], "station"],
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 1.5, 16, 4.5],
          "circle-color": "#ffffff",
          "circle-stroke-color": ["get", "color"],
          "circle-stroke-width": 1.5,
          "circle-opacity": ["get", "fade"],
          "circle-stroke-opacity": ["get", "fade"],
        },
      });
      // Names along the lines, as on a printed piste map. Labels that would collide are left out.
      // In the tilted view the letters face the viewer instead of lying flat on the ground.
      const halo: maplibregl.SymbolLayerSpecification["paint"] = { "text-halo-color": "#ffffff", "text-halo-width": 1.6, "text-opacity": ["get", "fade"] };
      instance.addLayer({
        id: "run-names",
        type: "symbol",
        source: "pistes",
        minzoom: 11.5,
        filter: ["all", ["==", ["get", "kind"], "piste"], ["!=", ["get", "name"], ""]],
        layout: { "symbol-placement": "line", "text-pitch-alignment": "viewport", "symbol-spacing": 320, "text-field": ["get", "name"], "text-font": LABEL_FONT, "text-size": 13, "text-offset": [0, -0.9] },
        paint: { "text-color": ["get", "color"], ...halo },
      });
      instance.addLayer({
        id: "area-names",
        type: "symbol",
        source: "pistes",
        minzoom: 11.5,
        filter: ["all", ["==", ["get", "kind"], "area"], ["!=", ["get", "name"], ""]],
        layout: { "text-field": ["get", "name"], "text-font": LABEL_FONT, "text-size": 12 },
        paint: { "text-color": ["get", "color"], ...halo },
      });
      instance.addLayer({
        id: "lift-names",
        type: "symbol",
        source: "pistes",
        minzoom: 12.5,
        filter: ["all", ["==", ["get", "kind"], "lift"], ["!=", ["get", "name"], ""]],
        layout: { "symbol-placement": "line", "text-pitch-alignment": "viewport", "symbol-spacing": 400, "text-field": ["get", "name"], "text-font": LABEL_FONT, "text-size": 12, "text-offset": [0, 0.9] },
        paint: { "text-color": LIFT_COLOR, ...halo },
      });
      for (const carrier of ALL_CARRIERS) instance.addImage(iconName(carrier), drawCarrier(carrier, LIFT_COLOR), { pixelRatio: 2 });
      instance.addLayer({
        id: "carriers",
        type: "symbol",
        source: "pistes",
        minzoom: 11.5,
        filter: ["==", ["get", "kind"], "carrier"],
        layout: { "icon-image": ["get", "icon"], "icon-allow-overlap": true, "icon-size": ["interpolate", ["linear"], ["zoom"], 11.5, 0.7, 14, 1] },
        paint: { "icon-opacity": ["get", "fade"] },
      });
      for (const layer of ["areas", "runs", "flats", "lifts", "stations", "carriers"]) {
        instance.on("click", layer, (event) => {
          const label = event.features?.[0]?.properties?.label;
          if (label) new maplibregl.Popup({ closeButton: false }).setLngLat(event.lngLat).setText(label).addTo(instance);
        });
      }
    });
    new maplibregl.Marker({ color: "#1479c9", scale: 0.7 }).setLngLat([resort.lon, resort.lat]).addTo(instance);

    return () => {
      instance.remove();
      map.current = null;
    };
  }, [state, resort]);

  useEffect(() => {
    const instance = map.current;
    if (!instance?.isStyleLoaded()) return;
    for (const layer of CONTOUR_LAYERS) {
      if (instance.getLayer(layer)) instance.setLayoutProperty(layer, "visibility", contours ? "visible" : "none");
    }
  }, [contours]);

  const toggleTilt = () => {
    map.current?.easeTo({ pitch: tilted ? 0 : PITCH_3D, duration: 600 });
    setTilted(!tilted);
  };

  if (state.status === "loading") return <p className="note">コース地図を読み込み中…</p>;
  if (state.status === "error") return <p className="note">コース地図を読み込めませんでした。</p>;

  return (
    <>
      <div className="piste-map-frame">
        <div className="piste-map" ref={container} />
        <button className="tilt-toggle" onClick={toggleTilt} aria-pressed={tilted}>
          {tilted ? "2D" : "3D"}
        </button>
        <button className="tilt-toggle contour-toggle" onClick={() => setContourChoice(contours ? "off" : "on")} aria-pressed={contours}>
          等高線
        </button>
      </div>
      <ul className="legend piste-legend">
        {DIFFICULTIES.map((level) => (
          <li key={level.key}>
            <span className="swatch line" style={{ background: level.color }} />
            {level.name}
          </li>
        ))}
        <li>
          <span className="swatch line flat" />
          緩斜面（{FLAT_DEG}度未満）
        </li>
        <li>
          <span className="swatch line dashed" style={{ color: LIFT_COLOR }} />
          リフト（○は乗り場・降り場、札は搬器と人数）
        </li>
      </ul>
      <p className="note">
        {state.data.area_name
          ? "薄い線は隣のゲレンデ。"
          : `半径${state.data.radius_m / 1000}km 以内のコースとリフト。隣のゲレンデと区別できていません。`}
        2本指で移動・回転・傾き。拡大するとコース名とリフト名。線をタップでも名前。白い点線の区間は緩く、スノーボードは止まりやすい。高さは{EXAGGERATION}倍に強調。出典: OpenStreetMap、Mapterhorn
      </p>
    </>
  );
}
