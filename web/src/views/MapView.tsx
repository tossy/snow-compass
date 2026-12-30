import type * as GeoJSON from "geojson";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { formatMinutes } from "../domain/score";
import type { Entry } from "../App";

interface Props {
  entries: Entry[];
}

type MetricId = "score" | "fresh" | "depth";

interface Metric {
  id: MetricId;
  name: string;
  unit: string;
  /** Lower bounds of the five color classes. */
  breaks: [number, number, number, number, number];
  value: (entry: Entry) => number | null;
}

const METRICS: Metric[] = [
  { id: "score", name: "スコア", unit: "点", breaks: [0, 20, 40, 60, 80], value: (entry) => entry.score.total },
  { id: "fresh", name: "新雪", unit: "cm", breaks: [0, 1, 5, 15, 30], value: (entry) => entry.score.freshCm },
  { id: "depth", name: "積雪", unit: "cm", breaks: [0, 30, 60, 100, 200], value: (entry) => entry.score.depthCm },
];

// One hue, light to dark: more is darker.
const RAMP = ["#84b9f3", "#519ced", "#257de0", "#1757ac", "#0e3d7e"];
const NO_DATA_COLOR = "#8a949c";

function colorFor(metric: Metric, value: number | null): string {
  if (value === null) return NO_DATA_COLOR;
  let index = 0;
  metric.breaks.forEach((lower, i) => {
    if (value >= lower) index = i;
  });
  return RAMP[index];
}

function popupContent(entry: Entry): HTMLElement {
  const { resort, score } = entry;
  const root = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = resort.name_ja;
  root.append(title);
  const lines = [
    `${score.status ?? "状況不明"}・スコア ${score.total}`,
    `積雪 ${score.depthCm === null ? "–" : `${score.depthCm}cm`}・新雪 ${score.freshCm === null ? "–" : `${Math.round(score.freshCm)}cm`}`,
    `車 ${score.driveMinutes === null ? "–" : formatMinutes(score.driveMinutes)}`,
  ];
  for (const text of lines) {
    const line = document.createElement("div");
    line.textContent = text;
    root.append(line);
  }
  return root;
}

// Flat overview map: OpenStreetMap raster tiles, no terrain.
const STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 14,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};

function toGeoJson(entries: Entry[], metric: Metric): GeoJSON.FeatureCollection<GeoJSON.Point> {
  return {
    type: "FeatureCollection",
    features: entries.map((entry) => {
      const value = metric.value(entry);
      return {
        type: "Feature",
        properties: {
          id: entry.resort.id,
          color: colorFor(metric, entry.score.operating || metric.id !== "score" ? value : null),
          // Low values are drawn first so that the best resorts stay on top where pins overlap.
          order: value ?? -1,
          tip: `${entry.resort.name_ja} ${value === null ? "–" : `${Math.round(value)}${metric.unit}`}`,
        },
        geometry: { type: "Point", coordinates: [entry.resort.lon, entry.resort.lat] },
      };
    }),
  };
}

export default function MapView({ entries }: Props) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const latest = useRef<Entry[]>(entries);
  const fittedFor = useRef("");
  const [ready, setReady] = useState(false);
  const [metricId, setMetricId] = useState<MetricId>("score");
  const metric = METRICS.find((m) => m.id === metricId)!;
  latest.current = entries;

  useEffect(() => {
    if (!container.current) return;
    const instance = new maplibregl.Map({
      container: container.current,
      style: STYLE,
      center: [138.5, 37.5],
      zoom: 5,
      maxZoom: 14,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: { compact: true },
    });
    instance.touchZoomRotate.disableRotation();
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");
    map.current = instance;

    const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: "map-tip" });
    instance.on("load", () => {
      instance.addSource("resorts", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      instance.addLayer({
        id: "resorts",
        type: "circle",
        source: "resorts",
        layout: { "circle-sort-key": ["get", "order"] },
        paint: {
          "circle-radius": 9,
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 2,
        },
      });
      instance.on("click", "resorts", (event) => {
        const feature = event.features?.[0];
        const entry = latest.current.find((candidate) => candidate.resort.id === feature?.properties?.id);
        if (!entry) return;
        tip.remove();
        new maplibregl.Popup({ offset: 12 })
          .setLngLat([entry.resort.lon, entry.resort.lat])
          .setDOMContent(popupContent(entry))
          .addTo(instance);
      });
      // Name and value on hover, for devices with a pointer.
      instance.on("mousemove", "resorts", (event) => {
        const feature = event.features?.[0];
        if (!feature) return;
        instance.getCanvas().style.cursor = "pointer";
        tip.setLngLat((feature.geometry as GeoJSON.Point).coordinates as [number, number]).setText(feature.properties.tip).addTo(instance);
      });
      instance.on("mouseleave", "resorts", () => {
        instance.getCanvas().style.cursor = "";
        tip.remove();
      });
      setReady(true);
    });

    return () => {
      instance.remove();
      map.current = null;
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    (map.current.getSource("resorts") as maplibregl.GeoJSONSource).setData(toGeoJson(entries, metric));

    // Refit only when the set of resorts changes, not when the day or metric changes.
    const key = entries.map((entry) => entry.resort.id).join(",");
    if (entries.length > 0 && fittedFor.current !== key) {
      fittedFor.current = key;
      const first: [number, number] = [entries[0].resort.lon, entries[0].resort.lat];
      const bounds = new maplibregl.LngLatBounds(first, first);
      for (const entry of entries) bounds.extend([entry.resort.lon, entry.resort.lat]);
      map.current.fitBounds(bounds, { padding: 32, maxZoom: 10, duration: 0 });
    }
  }, [ready, entries, metric]);

  return (
    <main>
      <div className="map-toolbar">
        <div className="segmented" role="group" aria-label="色で示す値">
          {METRICS.map((m) => (
            <button key={m.id} className={m.id === metricId ? "active" : ""} aria-pressed={m.id === metricId} onClick={() => setMetricId(m.id)}>
              {m.name}
            </button>
          ))}
        </div>
        <ul className="legend map-legend" aria-label={`${metric.name}の凡例`}>
          {metric.breaks.map((lower, i) => (
            <li key={lower}>
              <span className="swatch" style={{ background: RAMP[i] }} />
              {lower}
              {i === metric.breaks.length - 1 ? "+" : "〜"}
            </li>
          ))}
          <li>
            <span className="swatch" style={{ background: NO_DATA_COLOR }} />
            {metric.id === "score" ? "営業前" : "なし"}
          </li>
        </ul>
      </div>
      <div className="map" ref={container} />
    </main>
  );
}
