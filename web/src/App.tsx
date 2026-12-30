import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ResortCard } from "./components/ResortCard";
import { PRESETS, addDays, scoreResort } from "./domain/score";
import type { ResortScore } from "./domain/score";
import { daysBetween, seasonOf, todayInJapan } from "./domain/season";
import type { History, Latest, Normals, Origin, PisteIndex, Resort, ResortLive, RoadInfo } from "./domain/types";
import { CompareView } from "./views/CompareView";
import { SnowfallView } from "./views/SnowfallView";
import { readParam, writeParams } from "./urlState";
import { useStoredState } from "./useStoredState";

const DAY_COUNT = 7;
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const ALL_AREAS = "all";
const MIN_PISTES_FOR_MAP = 3;
const VIEWS = [
  { id: "ranking", name: "ランキング" },
  { id: "snowfall", name: "降雪" },
  { id: "map", name: "地図" },
  { id: "compare", name: "比較" },
] as const;

// The map library is large; load it only when the map is opened.
const MapView = lazy(() =>
  import("./views/MapView").catch(() => ({ default: () => <p className="message">地図を読み込めませんでした（通信が必要です）。</p> })),
);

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
  roadInfo: RoadInfo | null;
  normals: Normals | null;
  pisteIndex: PisteIndex | null;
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
  // A link can carry the whole selection: ?date=&origin=&preset=&area=&view=&resort=
  // URL values win over the stored ones, and the URL follows every change.
  const [dayOffset, setDayOffset] = useState(() => {
    const offset = daysBetween(todayInJapan(), readParam("date") ?? "");
    return offset >= 0 && offset < DAY_COUNT ? offset : 0;
  });
  const [storedOrigin, setOriginId] = useStoredState("origin", "setagaya", readParam("origin"));
  const [storedPreset, setPresetId] = useStoredState("preset", PRESETS[0].id, readParam("preset"));
  const [storedArea, setArea] = useStoredState("area", ALL_AREAS, readParam("area"));
  // A link to one resort opens the ranking, where its card is.
  const [view, setView] = useStoredState("view", "ranking", readParam("view") ?? (readParam("resort") ? "ranking" : null));
  const [openResortId, setOpenResortId] = useState(() => readParam("resort") ?? "");
  const [compareIds, setCompareIds] = useStoredState("compare", "");

  useEffect(() => {
    Promise.all([
      loadJson<Resort[]>("master/resorts.json"),
      loadJson<Origin[]>("master/origins.json"),
      loadJson<Latest>("latest.json"),
    ])
      .then(async ([resorts, origins, latest]) => {
        // History is optional: a new season has no file until the first collection.
        // Everything else is optional too: the app works without it.
        const [history, roadInfo, normals, pisteIndex] = await Promise.all([
          loadJson<History>(`history/${seasonOf(latest.today)}.json`).catch(() => null),
          loadJson<RoadInfo>("master/road_info.json").catch(() => null),
          loadJson<Normals>("climate/normals.json").catch(() => null),
          loadJson<PisteIndex>("pistes/index.json").catch(() => null),
        ]);
        setDataset({ resorts, origins, latest, history, roadInfo, normals, pisteIndex });
      })
      .catch((cause: unknown) => setError(String(cause)));
  }, []);

  // A link to one resort must show it: drop an area filter (stored on this device, or in
  // the link itself) that would hide the resort. Once, when the data arrives.
  useEffect(() => {
    const linked = dataset?.resorts.find((resort) => resort.id === readParam("resort"));
    if (linked && storedArea !== ALL_AREAS && linked.prefecture !== storedArea) setArea(ALL_AREAS);
    // Depends on the data only: later changes of the area are the user's.
  }, [dataset]);

  // Unknown ids (an old link, a removed origin) fall back to the defaults.
  const preset = PRESETS.find((item) => item.id === storedPreset) ?? PRESETS[0];
  const presetId = preset.id;
  const weights = preset.weights;
  const originId =
    !dataset || dataset.origins.some((origin) => origin.id === storedOrigin) ? storedOrigin : dataset.origins[0].id;
  const area =
    !dataset || dataset.resorts.some((resort) => resort.prefecture === storedArea) ? storedArea : ALL_AREAS;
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

  useEffect(() => {
    writeParams({
      date: targetDate,
      origin: originId,
      preset: presetId,
      area: area === ALL_AREAS ? "" : area,
      view: view === "ranking" ? "" : view,
      resort: openResortId,
    });
  }, [targetDate, originId, presetId, area, view, openResortId]);

  // Picking another day inside a card reorders the list. Keep that card where it was on
  // the screen, so the page does not jump under the finger.
  const anchor = useRef<{ id: string; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!anchor.current) return;
    const top = document.getElementById(anchor.current.id)?.getBoundingClientRect().top;
    if (top !== undefined) window.scrollBy({ top: top - anchor.current.top, behavior: "instant" });
    anchor.current = null;
  }, [dayOffset]);

  if (error) return <p className="message">データを読み込めませんでした: {error}</p>;
  if (!dataset) return <p className="message">読み込み中…</p>;

  const cardProps = (entry: Entry) => ({
    ...entry,
    today,
    targetDate,
    depthHistory: dataset.history?.resorts[entry.resort.id],
    roadInfo: dataset.roadInfo,
    normalCurve: dataset.normals?.resorts[entry.resort.id],
    // OpenStreetMap has almost no runs for a few resorts; a map of one line helps nobody.
    hasPisteMap: (dataset.pisteIndex?.[entry.resort.id]?.pistes ?? 0) >= MIN_PISTES_FOR_MAP,
    // The same resort on each of the coming days: which day to go.
    dayScores: () =>
      Array.from({ length: DAY_COUNT }, (_, offset) => {
        const date = addDays(today, offset);
        const score = scoreResort(entry.resort, entry.live, date, reportDate, originId, weights);
        return { date, total: score.total, snowfallCm: score.day?.snowfall_cm ?? null, weatherCode: score.day?.weather_code ?? null };
      }),
    onPickDate: (date: string) => {
      const id = `resort-${entry.resort.id}`;
      const top = document.getElementById(id)?.getBoundingClientRect().top;
      anchor.current = top === undefined ? null : { id, top };
      setDayOffset(daysBetween(today, date));
    },
    initiallyExpanded: entry.resort.id === openResortId,
    onToggle: (expanded: boolean) => setOpenResortId(expanded ? entry.resort.id : ""),
  });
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

      {view === "snowfall" && (
        <SnowfallView
          entries={ranked}
          today={today}
          targetDate={targetDate}
          normals={dataset.normals}
          onOpen={(resortId) => {
            setOpenResortId(resortId);
            setView("ranking");
          }}
        />
      )}

      {view !== "map" && view !== "compare" && view !== "snowfall" && (
  <main>
          {open.length === 0 && <p className="message">営業中のゲレンデがありません。</p>}
          {open.map((entry, index) => (
            <ResortCard key={entry.resort.id} rank={index + 1} {...cardProps(entry)} />
          ))}
  
          {closed.length > 0 && (
            <>
              <h2 className="section-title">営業前・休止中（{closed.length}）</h2>
              <p className="section-note">今日の営業状況で分けています。予報はタップで見られます。</p>
              {closed.map((entry) => (
                <ResortCard key={entry.resort.id} rank={null} {...cardProps(entry)} />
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
