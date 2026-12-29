import { normalBetween, snowOutlook } from "../domain/climate";
import { addDays } from "../domain/score";
import type { Normals } from "../domain/types";
import type { Entry } from "../App";

interface Props {
  entries: Entry[];
  today: string;
  targetDate: string;
  normals: Normals | null;
  onOpen: (resortId: string) => void;
}

const DAYS = 7;
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
/** Days with at least this much are drawn in the strong colour. */
const HEAVY_CM = 20;

/** Resorts by forecast snowfall over the coming week, with the amount per day. */
export function SnowfallView({ entries, today, targetDate, normals, onOpen }: Props) {
  const rows = entries
    .map((entry) => ({
      entry,
      outlook: snowOutlook(entry.live?.forecast, today, DAYS),
      normal: normalBetween(normals?.resorts[entry.resort.id], today, addDays(today, DAYS - 1)),
    }))
    .sort((a, b) => (b.outlook.totalCm ?? -1) - (a.outlook.totalCm ?? -1));
  const peak = Math.max(1, ...rows.flatMap((row) => row.outlook.days.map((day) => day.cm ?? 0)));
  const dates = Array.from({ length: DAYS }, (_, offset) => addDays(today, offset));

  return (
    <main>
      <p className="section-note">
        この先{DAYS}日間の山頂の降雪予報（cm）。多い順。タップでそのゲレンデを開きます。
      </p>
      <div className="snowfall-head" aria-hidden="true">
        <span />
        <div className="snow-bars">
          {dates.map((date) => {
            const day = new Date(`${date}T00:00:00Z`);
            return (
              <span key={date} className={date === targetDate ? "target" : undefined}>
                {day.getUTCDate()}
                <br />
                {WEEKDAYS[day.getUTCDay()]}
              </span>
            );
          })}
        </div>
        <span>合計</span>
      </div>
      {rows.map(({ entry, outlook, normal }, index) => (
        <button key={entry.resort.id} className="snowfall-row" onClick={() => onOpen(entry.resort.id)}>
          <span className="snowfall-name">
            <small>{index + 1}</small>
            <b>{entry.resort.name_ja}</b>
            <small>
              {entry.resort.prefecture}
              {!entry.score.operating && "・営業前/休止"}
            </small>
          </span>
          <span className="snow-bars">
            {outlook.days.map((day) => (
              <span key={day.date} className={day.date === targetDate ? "target" : undefined}>
                <i className={(day.cm ?? 0) >= HEAVY_CM ? "heavy" : undefined} style={{ height: `${((day.cm ?? 0) / peak) * 100}%` }} />
                <em>{day.cm === null ? "–" : day.cm >= 1 ? Math.round(day.cm) : ""}</em>
              </span>
            ))}
          </span>
          <span className="snowfall-total">
            <b>{outlook.totalCm === null ? "–" : Math.round(outlook.totalCm)}</b>
            <small>cm</small>
            {normal !== null && normal >= 1 && outlook.totalCm !== null && (
              <small className="vs">平年比 {Math.round((outlook.totalCm / normal) * 100)}%</small>
            )}
          </span>
        </button>
      ))}
    </main>
  );
}
