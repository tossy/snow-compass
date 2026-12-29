import { weatherIcon } from "../domain/score";

export interface DayScore {
  date: string;
  total: number;
  snowfallCm: number | null;
  weatherCode: number | null;
}

interface Props {
  days: DayScore[];
  targetDate: string;
  onPick: (date: string) => void;
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

/** The resort's score on each of the coming days: which day is the one to go. */
export function DayScores({ days, targetDate, onPick }: Props) {
  const best = Math.max(...days.map((day) => day.total));
  return (
    <div className="day-scores">
      {days.map((day) => {
        const date = new Date(`${day.date}T00:00:00Z`);
        const classes = ["day-score", day.date === targetDate ? "selected" : "", day.total === best ? "best" : ""];
        return (
          <button
            key={day.date}
            className={classes.join(" ").trim()}
            aria-pressed={day.date === targetDate}
            aria-label={`${date.getUTCMonth() + 1}月${date.getUTCDate()}日 スコア ${day.total}`}
            onClick={() => onPick(day.date)}
          >
            <small>
              {date.getUTCDate()}({WEEKDAYS[date.getUTCDay()]})
            </small>
            <span className="day-score-bar">
              <span style={{ height: `${day.total}%` }} />
            </span>
            <b>{day.total}</b>
            <small>
              {weatherIcon(day.weatherCode)}
              {day.snowfallCm !== null && day.snowfallCm >= 1 ? ` ${Math.round(day.snowfallCm)}` : ""}
            </small>
          </button>
        );
      })}
    </div>
  );
}
