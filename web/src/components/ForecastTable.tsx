import { weatherIcon, weatherLabel } from "../domain/score";
import { snowLine, snowLineText } from "../domain/snowline";
import type { SnowLine } from "../domain/snowline";
import type { ForecastDay, Resort } from "../domain/types";

interface Props {
  resort: Resort;
  days: ForecastDay[];
  targetDate: string;
}

interface Band {
  name: string;
  elevationM: number | null;
  snowfall: (day: ForecastDay) => number | null | undefined;
  rain: (day: ForecastDay) => number | null | undefined;
  tempMax: (day: ForecastDay) => number | null | undefined;
  tempMin: (day: ForecastDay) => number | null | undefined;
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const HEAVY_SNOW_CM = 10;
/** Less rain than this is not worth a warning. */
const RAIN_MM = 1;

const rounded = (value: number | null | undefined) => (value == null ? "–" : Math.round(value));

/** A snow line in the few characters a table cell has room for. */
function lineCell(line: SnowLine | null): { text: string; className?: string } {
  if (!line || line.kind === "dry") return { text: "–" };
  if (line.kind === "all-snow") return { text: "全山" };
  if (line.kind === "all-rain") return { text: "なし", className: "rain-line" };
  return { text: `${line.elevationM}m`, className: "rain-line" };
}

function shortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return `${date.getUTCDate()}(${WEEKDAYS[date.getUTCDay()]})`;
}

/** Forecast by day, with snowfall and temperature at the summit, halfway up and at the base. */
export function ForecastTable({ resort, days, targetDate }: Props) {
  const midM = resort.peak_m != null && resort.base_m != null ? Math.round((resort.peak_m + resort.base_m) / 2) : null;
  const bands: Band[] = [
    { name: "山頂", elevationM: resort.peak_m, snowfall: (d) => d.snowfall_cm, rain: (d) => d.rain_mm, tempMax: (d) => d.temp_max_c, tempMin: (d) => d.temp_min_c },
    { name: "中腹", elevationM: midM, snowfall: (d) => d.mid_snowfall_cm, rain: (d) => d.mid_rain_mm, tempMax: (d) => d.mid_temp_max_c, tempMin: (d) => d.mid_temp_min_c },
    { name: "ベース", elevationM: resort.base_m, snowfall: (d) => d.base_snowfall_cm, rain: (d) => d.base_rain_mm, tempMax: (d) => d.base_temp_max_c, tempMin: (d) => d.base_temp_min_c },
  ];
  const bandLabel = (band: Band) => (
    <th>
      {band.name}
      {band.elevationM != null && <small> {band.elevationM}m</small>}
    </th>
  );

  const targetDay = days.find((d) => d.date === targetDate);
  const targetLine = targetDay ? snowLineText(snowLine(resort, targetDay)) : null;

  return (
    <>
      <h4>標高別の予報</h4>
      {targetDay && targetLine && (
        <p className="snow-line">
          {shortDate(targetDay.date)}の雨雪の境: <strong>{targetLine}</strong>
        </p>
      )}
      <div className="table-scroll">
        <table className="forecast">
          <tbody>
            <tr>
              <th>日</th>
              {days.map((d) => (
                <td key={d.date} className={d.date === targetDate ? "target" : undefined}>
                  {shortDate(d.date)}
                </td>
              ))}
            </tr>
            <tr>
              <th>天気</th>
              {days.map((d) => (
                <td key={d.date} title={weatherLabel(d.weather_code)}>
                  {weatherIcon(d.weather_code)}
                </td>
              ))}
            </tr>

            <tr className="group">
              <th colSpan={days.length + 1}>降雪 cm（雨は mm）</th>
            </tr>
            {bands.map((band) => (
              <tr key={band.name}>
                {bandLabel(band)}
                {days.map((d) => {
                  const snow = band.snowfall(d);
                  const rain = band.rain(d);
                  return (
                    <td key={d.date} className={(snow ?? 0) >= HEAVY_SNOW_CM ? "snowy" : undefined}>
                      {rounded(snow)}
                      {(rain ?? 0) >= RAIN_MM && <small className="rain">雨{Math.round(rain!)}</small>}
                    </td>
                  );
                })}
              </tr>
            ))}

            <tr>
              <th>雪の下限</th>
              {days.map((d) => {
                const cell = lineCell(snowLine(resort, d));
                return (
                  <td key={d.date} className={cell.className}>
                    {cell.text}
                  </td>
                );
              })}
            </tr>

            <tr className="group">
              <th colSpan={days.length + 1}>気温 ℃（最高/最低）</th>
            </tr>
            {bands.map((band) => (
              <tr key={band.name}>
                {bandLabel(band)}
                {days.map((d) => (
                  <td key={d.date}>
                    {rounded(band.tempMax(d))}/{rounded(band.tempMin(d))}
                  </td>
                ))}
              </tr>
            ))}

            <tr className="group">
              <th colSpan={days.length + 1}>風 m/s</th>
            </tr>
            <tr>
              <th>
                山頂 <small>瞬間</small>
              </th>
              {days.map((d) => (
                <td key={d.date}>{rounded(d.gust_max_ms)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="note">雪の下限: 降るものの半分が雪になる標高の目安。全山 = ふもとまで雪、なし = 山頂まで雨、– = ほぼ降らない。</p>
    </>
  );
}
