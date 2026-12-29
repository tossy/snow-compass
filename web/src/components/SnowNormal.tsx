import { normalBetween, snowOutlook, vsNormal } from "../domain/climate";
import { addDays } from "../domain/score";
import type { ResortLive } from "../domain/types";

interface Props {
  live: ResortLive | undefined;
  /** Normal cumulative snowfall of this resort by day of season. */
  curve: number[] | undefined;
  today: string;
}

const OUTLOOK_DAYS = 7;
/** The bar is full at twice the normal amount. */
const BAR_FULL_RATIO = 2;

const monthDay = (isoDate: string) => `${Number(isoDate.slice(5, 7))}/${Number(isoDate.slice(8, 10))}`;

function Meter({ ratio }: { ratio: number }) {
  return (
    <span className="normal-meter" aria-hidden="true">
      <span className={ratio >= 1 ? "above" : "below"} style={{ width: `${Math.min(ratio / BAR_FULL_RATIO, 1) * 100}%` }} />
      <i />
    </span>
  );
}

/** This season's snowfall, and the coming week's forecast, against a normal year. */
export function SnowNormal({ live, curve, today }: Props) {
  const season = vsNormal(curve, live?.season_snowfall);
  const outlook = snowOutlook(live?.forecast, today, OUTLOOK_DAYS);
  const weekNormal = normalBetween(curve, today, addDays(today, OUTLOOK_DAYS - 1));
  const week = outlook.totalCm !== null && weekNormal !== null && weekNormal >= 1 ? outlook.totalCm / weekNormal : null;
  if (!season && week === null) return null;

  return (
    <>
      <h4>降雪の平年比</h4>
      <dl className="normals">
        {season && (
          <div>
            <dt>
              今季（{monthDay(season.from)}〜{monthDay(season.to)}）
            </dt>
            <dd>
              <b>{Math.round(season.ratio * 100)}%</b>
              <Meter ratio={season.ratio} />
            </dd>
          </div>
        )}
        {week !== null && (
          <div>
            <dt>この先{OUTLOOK_DAYS}日の予報</dt>
            <dd>
              <b>{Math.round(week * 100)}%</b>
              <Meter ratio={week} />
            </dd>
          </div>
        )}
      </dl>
      <p className="note">
        平年＝過去10シーズンの同じ時期の平均。山頂の気象モデルの値どうしを比べた目安で、実際の積雪量ではありません。
      </p>
    </>
  );
}
