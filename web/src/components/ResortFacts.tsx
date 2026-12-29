import { Suspense, lazy, useState } from "react";
import type { ReactNode } from "react";
import { courseCounts, liftList, lodgingUrl, roadInfoLinks, routeUrl } from "../domain/facilities";
import type { LiftType, Resort, RoadInfo } from "../domain/types";
import { Icon } from "./Icon";
import type { IconName } from "./Icon";

interface Props {
  resort: Resort;
  roadInfo: RoadInfo | null;
  hasPisteMap: boolean;
}

// The 3D map library is large (over 1 MB); load it only when a course map is opened.
// It is not kept for offline use until it has been opened once, so the import can fail.
const PisteMap = lazy(() =>
  import("./PisteMap").catch(() => ({ default: () => <p className="note">コース地図を読み込めませんでした（通信が必要です）。</p> })),
);

const LIFT_ICONS: Record<LiftType, IconName> = {
  gondola: "gondola",
  ropeway: "ropeway",
  quad: "chair",
  triple: "chair",
  double: "chair",
  single: "chair",
};

const LEVELS = [
  { key: "beginner", name: "初級", pct: "beginner_pct" },
  { key: "intermediate", name: "中級", pct: "intermediate_pct" },
  { key: "advanced", name: "上級", pct: "advanced_pct" },
] as const;

function Stat({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="stat">
      <Icon name={icon} size={20} />
      <div>
        <dt>{label}</dt>
        <dd>{children}</dd>
      </div>
    </div>
  );
}

function LinkChip({ icon, href, children }: { icon: IconName; href: string; children: ReactNode }) {
  return (
    <a className="link-chip" href={href} target="_blank" rel="noreferrer">
      <Icon name={icon} size={16} />
      {children}
    </a>
  );
}

function AccessRow({ icon, label, text }: { icon: IconName; label: string; text: string | null | undefined }) {
  if (!text) return null;
  return (
    <div className="access">
      <span className="access-icon">
        <Icon name={icon} size={20} />
      </span>
      <div>
        <b>{label}</b>
        {text}
      </div>
    </div>
  );
}

/** Facilities, access and outside links of a resort: the lower half of an opened card. */
export function ResortFacts({ resort, roadInfo, hasPisteMap }: Props) {
  const [mapOpen, setMapOpen] = useState(false);
  const lifts = liftList(resort.lifts);
  const liftTotal = lifts.reduce((sum, lift) => sum + lift.count, 0);
  const courses = courseCounts(resort);
  const hasLevels = LEVELS.every((level) => resort[level.pct] != null);
  const drop = resort.peak_m != null && resort.base_m != null ? resort.peak_m - resort.base_m : null;
  const roadLinks = roadInfoLinks(roadInfo, resort.prefecture);

  return (
    <>
      <h4>ゲレンデ情報</h4>
      <dl className="stats">
        <Stat icon="mountain" label="標高">
          {resort.base_m ?? "–"}〜{resort.peak_m ?? "–"}m{drop !== null && <small className="line">標高差 {drop}m</small>}
        </Stat>
        <Stat icon="flag" label="コース">
          {resort.course_count ?? "–"}
          <small> 本</small>
        </Stat>
        <Stat icon="length" label="最長滑走">
          {resort.longest_run_m ? (resort.longest_run_m / 1000).toFixed(1) : "–"}
          <small> km</small>
        </Stat>
        <Stat icon="slope" label="最大斜度">
          {resort.max_slope_deg ?? "–"}
          <small> 度</small>
        </Stat>
        {resort.ungroomed_pct != null && (
          <Stat icon="snow" label="非圧雪">
            {resort.ungroomed_pct}
            <small> %</small>
          </Stat>
        )}
        {resort.day_ticket_jpy && (
          <Stat icon="ticket" label="1日券（大人・参考）">
            {resort.day_ticket_jpy.toLocaleString()}
            <small> 円</small>
          </Stat>
        )}
      </dl>

      {hasLevels && (
        <>
          <div className="level-bar" role="img" aria-label="コースのレベル別の割合">
            {LEVELS.map((level) => (
              <span key={level.key} className={`level ${level.key}`} style={{ flexGrow: resort[level.pct] ?? 0 }} />
            ))}
          </div>
          <ul className="level-legend">
            {LEVELS.map((level) => (
              <li key={level.key}>
                <span className={`dot ${level.key}`} />
                {level.name} <b>{resort[level.pct]}%</b>
                {courses && <small>（約{courses[level.key]}本）</small>}
              </li>
            ))}
          </ul>
        </>
      )}

      {lifts.length > 0 && (
        <>
          <h4>リフト（計{liftTotal}基）</h4>
          <ul className="lifts">
            {lifts.map((lift) => (
              <li key={lift.type}>
                <Icon name={LIFT_ICONS[lift.type]} size={22} />
                <span>{lift.label}</span>
                <b>{lift.count}</b>
              </li>
            ))}
          </ul>
        </>
      )}

      {hasPisteMap && (
        <>
          <h4>コース地図</h4>
          {mapOpen ? (
            <Suspense fallback={<p className="note">コース地図を読み込み中…</p>}>
              <PisteMap resort={resort} />
            </Suspense>
          ) : (
            <button className="map-open" onClick={() => setMapOpen(true)}>
              <Icon name="pin" size={18} />
              コース地図を表示
            </button>
          )}
        </>
      )}

      <p className="link-chips">
        {resort.official_url && (
          <LinkChip icon="globe" href={resort.official_url}>
            公式サイト
          </LinkChip>
        )}
        {resort.live_camera_url && (
          <LinkChip icon="camera" href={resort.live_camera_url}>
            ライブカメラ
          </LinkChip>
        )}
        <LinkChip icon="snow" href={resort.surfsnow_url}>
          SURF&amp;SNOW
        </LinkChip>
      </p>

      <h4>アクセス・宿</h4>
      <AccessRow icon="car" label="車" text={resort.access?.car} />
      <AccessRow icon="train" label="電車" text={resort.access?.train} />
      <AccessRow icon="bus" label="路線バス" text={resort.access?.bus_contact} />
      <p className="link-chips">
        <LinkChip icon="pin" href={routeUrl(resort)}>
          ルート
        </LinkChip>
        <LinkChip icon="bed" href={lodgingUrl(resort)}>
          周辺の宿
        </LinkChip>
        {resort.bus_tour_url && (
          <LinkChip icon="bus" href={resort.bus_tour_url}>
            バスツアー
          </LinkChip>
        )}
      </p>

      {roadLinks.length > 0 && (
        <>
          <h4>道路情報</h4>
          <p className="link-chips">
            {roadLinks.map((link) => (
              <LinkChip key={link.url} icon="warning" href={link.url}>
                {link.name}
              </LinkChip>
            ))}
          </p>
        </>
      )}
    </>
  );
}
