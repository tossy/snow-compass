import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { ResortCard } from "./components/ResortCard";
import { PRESETS, addDays, scoreResort } from "./domain/score";
import type { ResortScore } from "./domain/score";
import { daysBetween, seasonOf, todayInJapan } from "./domain/season";
import type { History, Latest, Origin, Resort, ResortLive } from "./domain/types";
import { CompareView } from "./views/CompareView";
import { useStoredState } from "./useStoredState";

const DAY_COUNT = 7;
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const ALL_AREAS = "all";
const VIEWS = [
  { id: "ranking", name: "ランキング" },
  { id: "map", name: "地図" },
  { id: "compare", name: "比較" },
] as const;

// The map library is large; load it only when the map is opened.
const MapView = lazy(() => import("./views/MapView"));

export interface Entry {
  resort: Resort;
  live: ResortLive | undefined;
  score: ResortScore;
}

interface Dataset {
  resorts: Resort[];
  origins: Origin[];
  latest: Latest;
  history: History | null;
}

async function loadJson<T>(path: string): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${path}`, { cache: "no-cache" });
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

function dayLabel(isoDate: string, offset: number): { top: string; bottom: string } {
  const date = new Date(`${isoDate}T00:00:00Z`);
  const top = offset === 0 ? "今日" : offset === 1 ? "明日" : WEEKDAYS[date.getUTCDay()];
  return { top, bottom: `${date.getUTCMonth() + 1}/${date.getUTCDate()}` };
}

export function App() {
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dayOffset, setDayOffset] = useState(0);
  const [originId, setOriginId] = useStoredState("origin", "setagaya");
  const [presetId, setPresetId] = useStoredState("preset", PRESETS[0].id);
  const [area, setArea] = useStoredState("area", ALL_AREAS);
  const [view, setView] = useStoredState("view", "ranking");
  const [compareIds, setCompareIds] = useStoredState("compare", "");

  useEffect(() => {
    Promise.all([
      loadJson<Resort[]>("master/resorts.json"),
      loadJson<Origin[]>("master/origins.json"),
      loadJson<Latest>("latest.json"),
    ])
      .then(async ([resorts, origins, latest]) => {
        // History is optional: a new season has no file until the first collection.
        const history = await loadJson<History>(`history/${seasonOf(latest.today)}.json`).catch(() => null);
        setDataset({ resorts, origins, latest, history });
      })
      .catch((cause: unknown) => setError(String(cause)));
  }, []);

  const weights = (PRESETS.find((preset) => preset.id === presetId) ?? PRESETS[0]).weights;
  // The day buttons follow the calendar, not the data: a scheduled collection can run
  // hours late, and the forecast in the data still covers the coming days.
  const today = todayInJapan();
  const reportDate = dataset?.latest.today ?? "";
  const targetDate = addDays(today, dayOffset);

  const scored = useMemo<Entry[]>(() => {
    if (!dataset) return [];
    return dataset.resorts
      .map((resort) => ({
        resort,
        live: dataset.latest.resorts[resort.id],
        // reportDate: the reported overnight gain counts only for the day it was reported.
        score: scoreResort(resort, dataset.latest.resorts[resort.id], targetDate, reportDate, originId, weights),
      }))
      .sort((a, b) => b.score.total - a.score.total);
  }, [dataset, targetDate, reportDate, originId, weights]);
  const ranked = useMemo(
    () => scored.filter((entry) => area === ALL_AREAS || entry.resort.prefecture === area),
    [scored, area],
  );

  if (error) return <p className="message">データを読み込めませんでした: {error}</p>;
  if (!dataset) return <p className="message">読み込み中…</p>;

  const areas = [...new Set(dataset.resorts.map((resort) => resort.prefecture))];
  const open = ranked.filter((entry) => entry.score.operating);
  const closed = ranked.filter((entry) => !entry.score.operating);
  const staleDays = daysBetween(reportDate, today);
  const updated = new Date(dataset.latest.generated_at).toLocaleString("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <>
      <header className="header">
        <h1>Snow Compass</h1>
        <p className="updated">更新 {updated}</p>
      </header>

      {staleDays > 0 && (
        <p className="stale" role="status">
          データは {Number(reportDate.slice(5, 7))}/{Number(reportDate.slice(8, 10))} 時点です（{staleDays}日前）。
          積雪と営業状況は古い可能性があります。
        </p>
      )}

      <nav className="days" aria-label="行く日">
        {Array.from({ length: DAY_COUNT }, (_, offset) => {
          const label = dayLabel(addDays(today, offset), offset);
          return (
            <button
              key={offset}
              className={offset === dayOffset ? "day active" : "day"}
              aria-pressed={offset === dayOffset}
              onClick={() => setDayOffset(offset)}
            >
              <span>{label.top}</span>
              <small>{label.bottom}</small>
            </button>
          );
        })}
      </nav>

      <section className="controls">
        <label>
          出発地
          <select value={originId} onChange={(event) => setOriginId(event.target.value)}>
            {dataset.origins.map((origin) => (
              <option key={origin.id} value={origin.id}>
                {origin.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          重視
          <select value={presetId} onChange={(event) => setPresetId(event.target.value)}>
            {PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          エリア
          <select value={area} onChange={(event) => setArea(event.target.value)}>
            <option value={ALL_AREAS}>すべて</option>
            {areas.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <nav className="tabs" aria-label="表示">
        {VIEWS.map((item) => (
          <button key={item.id} className={item.id === view ? "active" : ""} aria-pressed={item.id === view} onClick={() => setView(item.id)}>
            {item.name}
          </button>
        ))}
      </nav>

      {view === "map" && (
        <Suspense fallback={<p className="message">地図を読み込み中…</p>}>
          <MapView entries={ranked} />
        </Suspense>
      )}

      {view === "compare" && (
        <CompareView
          entries={scored}
          selectedIds={compareIds ? compareIds.split(",") : []}
          onChange={(ids) => setCompareIds(ids.join(","))}
          history={dataset.history}
          today={today}
        />
      )}

      {view !== "map" && view !== "compare" && (
  <main>
          {open.length === 0 && <p className="message">営業中のゲレンデがありません。</p>}
          {open.map((entry, index) => (
            <ResortCard key={entry.resort.id} rank={index + 1} today={today} targetDate={targetDate} depthHistory={dataset.history?.resorts[entry.resort.id]} {...entry} />
          ))}
  
          {closed.length > 0 && (
            <>
              <h2 className="section-title">営業前・休止中（{closed.length}）</h2>
              <p className="section-note">今日の営業状況で分けています。予報はタップで見られます。</p>
              {closed.map((entry) => (
                <ResortCard key={entry.resort.id} rank={null} today={today} targetDate={targetDate} depthHistory={dataset.history?.resorts[entry.resort.id]} {...entry} />
              ))}
            </>
          )}
        </main>
      )}

      <footer className="footer">
        {dataset.latest.errors.length > 0 && <p>取得できなかった情報: {dataset.latest.errors.length}件</p>}
        <p>
          積雪・営業状況: <a href="https://surfsnow.jp/">SURF&amp;SNOW</a> ／ 予報:{" "}
          <a href="https://open-meteo.com/">Open-Meteo</a>
        </p>
        <p>移動時間は渋滞・雪道を含まない目安です。出かける前に公式情報を確認してください。</p>
      </footer>
    </>
  );
}
