import { useEffect, useRef, useState } from "react";
import { courseCounts, liftSummary, lodgingUrl, roadInfoLinks, routeUrl } from "../domain/facilities";
import { FACTOR_LABELS, formatMinutes, weatherIcon, weatherLabel } from "../domain/score";
import type { ResortScore } from "../domain/score";
import type { Resort, ResortLive, RoadInfo } from "../domain/types";
import { DepthChart } from "./DepthChart";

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
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const card = useRef<HTMLElement>(null);
  const { day } = score;
  const upcoming = live?.forecast?.filter((d) => d.date >= today) ?? [];
  const lifts = liftSummary(resort.lifts);
  const courses = courseCounts(resort);
  const access = resort.access;
  const roadLinks = roadInfoLinks(roadInfo, resort.prefecture);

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

          <h4>ゲレンデ情報</h4>
          <p className="profile">
            標高 {resort.base_m ?? "–"}〜{resort.peak_m ?? "–"}m ／ {resort.course_count ?? "–"}コース ／ 最長{" "}
            {resort.longest_run_m ? `${(resort.longest_run_m / 1000).toFixed(1)}km` : "–"} ／ 最大{" "}
            {resort.max_slope_deg ?? "–"}度
            <br />
            初級 {resort.beginner_pct ?? "–"}%・中級 {resort.intermediate_pct ?? "–"}%・上級 {resort.advanced_pct ?? "–"}
            % ／ 非圧雪 {resort.ungroomed_pct ?? "–"}%
            {courses && (
              <>
                <br />
                コース数の目安: 初級 {courses.beginner}・中級 {courses.intermediate}・上級 {courses.advanced}
              </>
            )}
            {lifts && (
              <>
                <br />
                リフト: {lifts}
              </>
            )}
            {resort.day_ticket_jpy && (
              <>
                <br />
                1日券 {resort.day_ticket_jpy.toLocaleString()}円（大人・参考）
              </>
            )}
          </p>
          <p className="links">
            {resort.official_url && (
              <a href={resort.official_url} target="_blank" rel="noreferrer">
                公式サイト
              </a>
            )}
            <a href={resort.surfsnow_url} target="_blank" rel="noreferrer">
              SURF&amp;SNOW
            </a>
            {resort.live_camera_url && (
              <a href={resort.live_camera_url} target="_blank" rel="noreferrer">
                ライブカメラ
              </a>
            )}
          </p>

          <h4>アクセス・宿</h4>
          {access?.car && <p className="access"><b>車</b> {access.car}</p>}
          {access?.train && <p className="access"><b>電車・バス</b> {access.train}</p>}
          {access?.bus_contact && <p className="access"><b>路線バス</b> {access.bus_contact}</p>}
          <p className="links">
            <a href={routeUrl(resort)} target="_blank" rel="noreferrer">
              ルート
            </a>
            <a href={lodgingUrl(resort)} target="_blank" rel="noreferrer">
              周辺の宿
            </a>
            {resort.bus_tour_url && (
              <a href={resort.bus_tour_url} target="_blank" rel="noreferrer">
                バスツアー
              </a>
            )}
          </p>
          {roadLinks.length > 0 && (
            <>
              <h4>道路情報</h4>
              <p className="links">
                {roadLinks.map((link) => (
                  <a key={link.url} href={link.url} target="_blank" rel="noreferrer">
                    {link.name}
                  </a>
                ))}
              </p>
            </>
          )}
        </div>
      )}
    </article>
  );
}
