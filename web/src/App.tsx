import { useEffect, useMemo, useState } from "react";
import { ResortCard } from "./components/ResortCard";
import { PRESETS, addDays, scoreResort } from "./domain/score";
import type { Latest, Origin, Resort } from "./domain/types";
import { useStoredState } from "./useStoredState";

const DAY_COUNT = 7;
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const ALL_AREAS = "all";

interface Dataset {
  resorts: Resort[];
  origins: Origin[];
  latest: Latest;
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

  useEffect(() => {
    Promise.all([
      loadJson<Resort[]>("master/resorts.json"),
      loadJson<Origin[]>("master/origins.json"),
      loadJson<Latest>("latest.json"),
    ])
      .then(([resorts, origins, latest]) => setDataset({ resorts, origins, latest }))
      .catch((cause: unknown) => setError(String(cause)));
  }, []);

  const weights = (PRESETS.find((preset) => preset.id === presetId) ?? PRESETS[0]).weights;
  const today = dataset?.latest.today ?? "";
  const targetDate = today ? addDays(today, dayOffset) : "";

  const ranked = useMemo(() => {
    if (!dataset) return [];
    return dataset.resorts
      .filter((resort) => area === ALL_AREAS || resort.prefecture === area)
      .map((resort) => ({
        resort,
        live: dataset.latest.resorts[resort.id],
        score: scoreResort(resort, dataset.latest.resorts[resort.id], targetDate, today, originId, weights),
      }))
      .sort((a, b) => b.score.total - a.score.total);
  }, [dataset, area, targetDate, today, originId, weights]);

  if (error) return <p className="message">データを読み込めませんでした: {error}</p>;
  if (!dataset) return <p className="message">読み込み中…</p>;

  const areas = [...new Set(dataset.resorts.map((resort) => resort.prefecture))];
  const open = ranked.filter((entry) => entry.score.operating);
  const closed = ranked.filter((entry) => !entry.score.operating);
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

      <main>
        {open.length === 0 && <p className="message">営業中のゲレンデがありません。</p>}
        {open.map((entry, index) => (
          <ResortCard key={entry.resort.id} rank={index + 1} today={today} targetDate={targetDate} {...entry} />
        ))}

        {closed.length > 0 && (
          <>
            <h2 className="section-title">営業前・休止中（{closed.length}）</h2>
            <p className="section-note">今日の営業状況で分けています。予報はタップで見られます。</p>
            {closed.map((entry) => (
              <ResortCard key={entry.resort.id} rank={null} today={today} targetDate={targetDate} {...entry} />
            ))}
          </>
        )}
      </main>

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
