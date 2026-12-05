import { DepthChart, SERIES_COLORS } from "../components/DepthChart";
import { formatMinutes, weatherIcon, weatherLabel } from "../domain/score";
import type { History } from "../domain/types";
import type { Entry } from "../App";

interface Props {
  entries: Entry[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  history: History | null;
  today: string;
}

export const MAX_COMPARE = 3;

const cm = (value: number | null) => (value === null ? "–" : `${Math.round(value)}cm`);
const degrees = (max: number | null | undefined, min: number | null | undefined) =>
  max == null || min == null ? "–" : `${Math.round(max)} / ${Math.round(min)}℃`;

export function CompareView({ entries, selectedIds, onChange, history, today }: Props) {
  const selected = selectedIds
    .map((id) => entries.find((entry) => entry.resort.id === id))
    .filter((entry): entry is Entry => entry !== undefined);
  const candidates = [...entries]
    .filter((entry) => !selectedIds.includes(entry.resort.id))
    .sort((a, b) => a.resort.name_ja.localeCompare(b.resort.name_ja, "ja"));

  const rows: { label: string; cell: (entry: Entry) => React.ReactNode }[] = [
    { label: "スコア", cell: ({ score }) => <strong>{score.total}</strong> },
    { label: "状況", cell: ({ score }) => score.status ?? "不明" },
    { label: "積雪", cell: ({ score }) => cm(score.depthCm) },
    { label: "新雪", cell: ({ score }) => cm(score.freshCm) },
    { label: "雪質", cell: ({ score }) => score.snowQuality ?? "–" },
    {
      label: "天気",
      cell: ({ score }) => (score.day ? `${weatherIcon(score.day.weather_code)} ${weatherLabel(score.day.weather_code)}` : "–"),
    },
    { label: "山頂気温", cell: ({ score }) => degrees(score.day?.temp_max_c, score.day?.temp_min_c) },
    { label: "ベース気温", cell: ({ score }) => degrees(score.day?.base_temp_max_c, score.day?.base_temp_min_c) },
    { label: "瞬間風速", cell: ({ score }) => (score.day?.gust_max_ms == null ? "–" : `${Math.round(score.day.gust_max_ms)}m/s`) },
    { label: "車", cell: ({ score }) => (score.driveMinutes === null ? "–" : formatMinutes(score.driveMinutes)) },
    { label: "標高", cell: ({ resort }) => `${resort.base_m ?? "–"}〜${resort.peak_m ?? "–"}m` },
    { label: "コース数", cell: ({ resort }) => resort.course_count ?? "–" },
    { label: "最長", cell: ({ resort }) => (resort.longest_run_m ? `${(resort.longest_run_m / 1000).toFixed(1)}km` : "–") },
    {
      label: "初/中/上",
      cell: ({ resort }) => `${resort.beginner_pct ?? "–"}/${resort.intermediate_pct ?? "–"}/${resort.advanced_pct ?? "–"}%`,
    },
    { label: "非圧雪", cell: ({ resort }) => (resort.ungroomed_pct === null ? "–" : `${resort.ungroomed_pct}%`) },
  ];

  return (
    <main>
      <div className="chips">
        {selected.map((entry, index) => (
          <button
            key={entry.resort.id}
            className="chip"
            onClick={() => onChange(selectedIds.filter((id) => id !== entry.resort.id))}
            aria-label={`${entry.resort.name_ja} を外す`}
          >
            <span className="swatch" style={{ background: SERIES_COLORS[index] }} />
            {entry.resort.name_ja} ✕
          </button>
        ))}
        {selected.length < MAX_COMPARE && (
          <select
            className="chip-select"
            value=""
            aria-label="比較するゲレンデを追加"
            onChange={(event) => event.target.value && onChange([...selectedIds, event.target.value])}
          >
            <option value="">＋ ゲレンデを追加</option>
            {candidates.map((entry) => (
              <option key={entry.resort.id} value={entry.resort.id}>
                {entry.resort.name_ja}
              </option>
            ))}
          </select>
        )}
      </div>

      {selected.length === 0 ? (
        <p className="message">ゲレンデを2〜3か所選ぶと、横に並べて比べられます。</p>
      ) : (
        <>
          <section className="panel">
            <h2 className="panel-title">今シーズンの積雪（cm）</h2>
            <DepthChart
              endDate={today}
              series={selected.map((entry) => ({
                id: entry.resort.id,
                name: entry.resort.name_ja,
                values: history?.resorts[entry.resort.id] ?? {},
              }))}
            />
          </section>

          <section className="panel table-scroll">
            <table className="compare">
              <thead>
                <tr>
                  <th />
                  {selected.map((entry, index) => (
                    <th key={entry.resort.id}>
                      <span className="swatch" style={{ background: SERIES_COLORS[index] }} />
                      {entry.resort.name_ja}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label}>
                    <th>{row.label}</th>
                    {selected.map((entry) => (
                      <td key={entry.resort.id}>{row.cell(entry)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </main>
  );
}
