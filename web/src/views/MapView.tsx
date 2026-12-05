import L from "leaflet";
import "leaflet/dist/leaflet.css";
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

export default function MapView({ entries }: Props) {
  const container = useRef<HTMLDivElement | null>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef<L.LayerGroup | null>(null);
  const fittedFor = useRef("");
  const [metricId, setMetricId] = useState<MetricId>("score");
  const metric = METRICS.find((m) => m.id === metricId)!;

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current, { zoomControl: true, attributionControl: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 14,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(instance);
    markers.current = L.layerGroup().addTo(instance);
    map.current = instance;
    return () => {
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    if (!map.current || !markers.current) return;
    markers.current.clearLayers();
    // Draw low values first so that the best resorts stay on top where pins overlap.
    const ordered = [...entries].sort((a, b) => (metric.value(a) ?? -1) - (metric.value(b) ?? -1));
    for (const entry of ordered) {
      const value = metric.value(entry);
      const marker = L.circleMarker([entry.resort.lat, entry.resort.lon], {
        radius: 9,
        color: "#ffffff",
        weight: 2,
        fillColor: colorFor(metric, entry.score.operating || metric.id !== "score" ? value : null),
        fillOpacity: 1,
      });
      marker.bindTooltip(`${entry.resort.name_ja} ${value === null ? "–" : `${Math.round(value)}${metric.unit}`}`);
      marker.bindPopup(popupContent(entry));
      marker.addTo(markers.current);
    }

    // Refit only when the set of resorts changes, not when the day or metric changes.
    const key = entries.map((entry) => entry.resort.id).join(",");
    if (entries.length > 0 && fittedFor.current !== key) {
      fittedFor.current = key;
      map.current.fitBounds(L.latLngBounds(entries.map((entry) => [entry.resort.lat, entry.resort.lon])), {
        padding: [24, 24],
        maxZoom: 10,
      });
    }
  }, [entries, metric]);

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
