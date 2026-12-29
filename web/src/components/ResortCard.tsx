import { useEffect, useRef, useState } from "react";
import { FACTOR_LABELS, formatMinutes, weatherIcon, weatherLabel } from "../domain/score";
import type { ResortScore } from "../domain/score";
import type { Resort, ResortLive, RoadInfo } from "../domain/types";
import { DayScores } from "./DayScores";
import type { DayScore } from "./DayScores";
import { DepthChart } from "./DepthChart";
import { ResortFacts } from "./ResortFacts";
import { SnowNormal } from "./SnowNormal";

interface Props {
  rank: number | null;
  resort: Resort;
  live: ResortLive | undefined;
  score: ResortScore;
  today: string;
  targetDate: string;
  /** ISO date -> depth in cm for the current season */
  depthHistory: Record<string, number> | undefined;
  roadInfo: RoadInfo | null;
  /** Normal cumulative snowfall by day of season, when known. */
  normalCurve: number[] | undefined;
  hasPisteMap: boolean;
  /** Scores of this resort for the coming days. Called only while the card is open. */
  dayScores: () => DayScore[];
  onPickDate: (date: string) => void;
  /** Open on first render and scroll into view: the card a shared link points at. */
  initiallyExpanded: boolean;
  onToggle: (expanded: boolean) => void;
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);
const temp = (value: number | null | undefined) => (value == null ? "–" : `${Math.round(value)}℃`);

function shortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return `${date.getUTCDate()}(${WEEKDAYS[date.getUTCDay()]})`;
}

export function ResortCard(props: Props) {
  const { rank, resort, live, score, today, targetDate, depthHistory, roadInfo, initiallyExpanded, onToggle } = props;
  const { normalCurve, hasPisteMap, dayScores, onPickDate } = props;
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const card = useRef<HTMLElement>(null);
  const { day } = score;
  const upcoming = live?.forecast?.filter((d) => d.date >= today) ?? [];

  useEffect(() => {
    if (initiallyExpanded) card.current?.scrollIntoView({ block: "start" });
    // Only on first render: later toggles must not move the page.
  }, []);

  const toggle = () => {
    setExpanded(!expanded);
    onToggle(!expanded);
  };

  return (
    <article ref={card} id={`resort-${resort.id}`} className={score.operating ? "card" : "card closed"}>
      <button className="card-main" aria-expanded={expanded} onClick={toggle}>
        <div className="rank">{rank ?? "–"}</div>
        <div className="card-body">
          <div className="card-title">
            <h3>
              {resort.name_ja}
              {resort.powder_pick && <span className="tag powder">パウダー</span>}
            </h3>
            <p className="sub">
              {resort.prefecture}・{score.status ?? "状況不明"}
              {score.snowQuality && `・${score.snowQuality}`}
            </p>
          </div>
          <dl className="facts">
            <div>
              <dt>積雪</dt>
              <dd>
                {score.depthCm === null ? "–" : `${score.depthCm}cm`}
                {score.depthChangeCm !== null && score.depthChangeCm !== 0 && (
                  <small className={score.depthChangeCm > 0 ? "up" : "down"}> {signed(score.depthChangeCm)}</small>
                )}
              </dd>
            </div>
            <div>
              <dt>新雪</dt>
              <dd>{score.freshCm === null ? "–" : `${Math.round(score.freshCm)}cm`}</dd>
            </div>
            <div>
              <dt>天気</dt>
              <dd>
                {weatherIcon(day?.weather_code ?? null)} {temp(day?.temp_max_c)}
              </dd>
            </div>
            <div>
              <dt>風</dt>
              <dd>{day?.gust_max_ms == null ? "–" : `${Math.round(day.gust_max_ms)}m/s`}</dd>
            </div>
            <div>
              <dt>車</dt>
              <dd>{score.driveMinutes === null ? "–" : formatMinutes(score.driveMinutes)}</dd>
            </div>
          </dl>
        </div>
        <div className="score" aria-label={`スコア ${score.total}`}>
          {score.total}
        </div>
      </button>

      {expanded && (
        <div className="detail">
          <h4>スコアの内訳</h4>
          <ul className="breakdown">
            {score.factors
              .filter((factor) => factor.max > 0)
              .map((factor) => (
                <li key={factor.key}>
                  <span className="factor-name">{FACTOR_LABELS[factor.key]}</span>
                  <span className="bar">
                    <span style={{ width: `${(factor.points / factor.max) * 100}%` }} />
                  </span>
                  <span className="factor-points">
                    {Math.round(factor.points)}/{factor.max}
                  </span>
                  <span className="factor-detail">{factor.detail}</span>
                </li>
              ))}
          </ul>

          <h4>日別スコア（どの日に行くか）</h4>
          <DayScores days={dayScores()} targetDate={targetDate} onPick={onPickDate} />
          <p className="note">数字はスコア、下は天気と山頂の降雪（cm）。青がいちばん高い日。タップで日を切り替え。</p>

          {upcoming.length > 0 && (
            <>
              <h4>予報（山頂 {resort.peak_m ?? "–"}m）</h4>
              <div className="table-scroll">
                <table className="forecast">
                  <tbody>
                    <tr>
                      <th>日</th>
                      {upcoming.map((d) => (
                          <td key={d.date} className={d.date === targetDate ? "target" : undefined}>
                            {shortDate(d.date)}
                          </td>
                        ))}
                    </tr>
                    <tr>
                      <th>天気</th>
                      {upcoming.map((d) => (
                          <td key={d.date} title={weatherLabel(d.weather_code)}>
                            {weatherIcon(d.weather_code)}
                          </td>
                        ))}
                    </tr>
                    <tr>
                      <th>降雪cm</th>
                      {upcoming.map((d) => (
                          <td key={d.date} className={(d.snowfall_cm ?? 0) >= 10 ? "snowy" : undefined}>
                            {d.snowfall_cm == null ? "–" : Math.round(d.snowfall_cm)}
                          </td>
                        ))}
                    </tr>
                    <tr>
                      <th>山頂℃</th>
                      {upcoming.map((d) => (
                          <td key={d.date}>
                            {d.temp_max_c == null ? "–" : Math.round(d.temp_max_c)}/
                            {d.temp_min_c == null ? "–" : Math.round(d.temp_min_c)}
                          </td>
                        ))}
                    </tr>
                    <tr>
                      <th>ベース℃</th>
                      {upcoming.map((d) => (
                          <td key={d.date}>
                            {d.base_temp_max_c == null ? "–" : Math.round(d.base_temp_max_c)}/
                            {d.base_temp_min_c == null ? "–" : Math.round(d.base_temp_min_c)}
                          </td>
                        ))}
                    </tr>
                    <tr>
                      <th>瞬間風速</th>
                      {upcoming.map((d) => (
                          <td key={d.date}>{d.gust_max_ms == null ? "–" : Math.round(d.gust_max_ms)}</td>
                        ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          <SnowNormal live={live} curve={normalCurve} today={today} />

          {live?.snow && (
            <>
              <h4>今シーズンの積雪（cm）</h4>
              <DepthChart endDate={today} series={[{ id: resort.id, name: resort.name_ja, values: depthHistory ?? {} }]} />
              <h4>直近の積雪（cm）</h4>
              <div className="table-scroll">
                <table className="forecast">
                  <tbody>
                    <tr>
                      <th>日</th>
                      {live.snow.map((d) => (
                        <td key={d.date}>{shortDate(d.date)}</td>
                      ))}
                    </tr>
                    <tr>
                      <th>積雪</th>
                      {live.snow.map((d) => (
                        <td key={d.date}>{d.snow_depth_cm ?? "–"}</td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          <ResortFacts resort={resort} roadInfo={roadInfo} hasPisteMap={hasPisteMap} />
        </div>
      )}
    </article>
  );
}
