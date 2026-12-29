"""Daily collection: Surf&Snow snow reports + Open-Meteo forecast -> ``data/*.json``.

One failing resort never stops the run. A value that could not be collected is ``null``
and the reason goes to ``errors`` in ``latest.json``. The run exits non-zero only when
too many resorts failed, so that a broken parser is noticed in CI.

Usage: uv run python -m snow_collector.build_dataset
"""

from __future__ import annotations

import json
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import requests

from snow_collector import climate, open_meteo, surfsnow

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
JST = timezone(timedelta(hours=9))
REQUEST_INTERVAL_SECONDS = 1.0
MAX_FAILURE_RATIO = 0.3
SEASON_START_MONTH = 9
SNAPSHOT_FIELDS = (
    "snowfall_cm",
    "rain_mm",
    "temp_max_c",
    "temp_min_c",
    "base_temp_max_c",
    "base_temp_min_c",
    "mid_snowfall_cm",
    "base_snowfall_cm",
    "wind_max_ms",
    "gust_max_ms",
    "weather_code",
)


def season_of(day: date) -> str:
    start = day.year if day.month >= SEASON_START_MONTH else day.year - 1
    return f"{start}-{start + 1}"


def read_json(path: Path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def write_json(path: Path, payload, *, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if compact:
        text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    else:
        text = json.dumps(payload, ensure_ascii=False, indent=2)
    path.write_text(text + "\n", encoding="utf-8")


def collect_snow(resorts: list[dict], today: date) -> tuple[dict[str, list[dict]], list[dict]]:
    session = requests.Session()
    reports: dict[str, list[dict]] = {}
    errors: list[dict] = []
    for i, resort in enumerate(resorts):
        if i:
            time.sleep(REQUEST_INTERVAL_SECONDS)
        try:
            html = surfsnow.fetch(resort["surfsnow_id"], "we", session)
            reports[resort["id"]] = surfsnow.parse_snow_history(html, today)
        except Exception as exc:  # noqa: BLE001 - any failure is recorded per resort
            errors.append({"resort_id": resort["id"], "source": "surfsnow", "message": str(exc)})
    return reports, errors


def mid_elevation(resort: dict) -> int | None:
    """Halfway between base and peak, or None when either is unknown."""
    if resort["peak_m"] is None or resort["base_m"] is None:
        return None
    return round((resort["peak_m"] + resort["base_m"]) / 2)


def collect_forecast(resorts: list[dict]) -> tuple[dict[str, list[dict]], list[dict]]:
    """Forecast at three elevations. The same weather falls as snow at the peak and as rain
    at the base on a warm day, so snowfall, rain and temperature are kept per elevation.

    The peak values keep their plain names (``snowfall_cm``, wind, weather); the others are
    prefixed with ``mid_`` and ``base_``.
    """
    try:
        peak = open_meteo.fetch_daily([(r["lat"], r["lon"], r["peak_m"]) for r in resorts])
        mid = open_meteo.fetch_daily([(r["lat"], r["lon"], mid_elevation(r)) for r in resorts])
        base = open_meteo.fetch_daily([(r["lat"], r["lon"], r["base_m"]) for r in resorts])
    except Exception as exc:  # noqa: BLE001
        return {}, [{"resort_id": None, "source": "open_meteo", "message": str(exc)}]

    forecasts = {}
    for resort, peak_days, mid_days, base_days in zip(resorts, peak, mid, base):
        mid_by_date = {d["date"]: d for d in mid_days}
        base_by_date = {d["date"]: d for d in base_days}
        days = []
        for day in peak_days:
            at_mid = mid_by_date.get(day["date"], {})
            at_base = base_by_date.get(day["date"], {})
            days.append(
                {
                    **day,
                    "mid_snowfall_cm": at_mid.get("snowfall_cm"),
                    "mid_rain_mm": at_mid.get("rain_mm"),
                    "mid_temp_max_c": at_mid.get("temp_max_c"),
                    "mid_temp_min_c": at_mid.get("temp_min_c"),
                    "base_snowfall_cm": at_base.get("snowfall_cm"),
                    "base_temp_max_c": at_base.get("temp_max_c"),
                    "base_temp_min_c": at_base.get("temp_min_c"),
                    "base_rain_mm": at_base.get("rain_mm"),
                }
            )
        forecasts[resort["id"]] = days
    return forecasts, []


def collect_season_snowfall(resorts: list[dict], today: date) -> tuple[dict[str, dict], list[dict]]:
    """Snowfall at the peak since 1 November, up to yesterday, from the Open-Meteo archive.

    The site compares it with ``data/climate/normals.json``. Outside the snowfall season,
    and when the archive cannot be read, resorts simply have no value.
    """
    start = climate.snow_season_start(today)
    end = today - timedelta(days=1)  # today is not a full day yet
    if start is None or end < start:
        return {}, []
    try:
        series = climate.fetch_daily_snowfall([(r["lat"], r["lon"], r["peak_m"]) for r in resorts], start, end)
    except Exception as exc:  # noqa: BLE001
        return {}, [{"resort_id": None, "source": "open_meteo_archive", "message": str(exc)}]
    totals = {}
    for resort, daily in zip(resorts, series):
        total = climate.season_total(daily, start, end)
        if total is not None:
            totals[resort["id"]] = total
    return totals, []


def merge_history(history: dict, reports: dict[str, list[dict]], season: str) -> dict:
    """Add the reported days to the season file. Each run re-reads 7 days, so a missed run
    is backfilled by the next one. Days without a reported depth are not stored."""
    history.setdefault("season", season)
    by_resort = history.setdefault("resorts", {})
    for resort_id, days in reports.items():
        stored = by_resort.setdefault(resort_id, {})
        for day in days:
            if day["snow_depth_cm"] is not None and season_of(date.fromisoformat(day["date"])) == season:
                stored[day["date"]] = day["snow_depth_cm"]
        by_resort[resort_id] = dict(sorted(stored.items()))
    return history


def forecast_snapshot_rows(forecasts: dict[str, list[dict]], today: date) -> list[dict]:
    """One row per resort: the forecast as issued today, for today and the days after.

    Each field is a list aligned with ``target_dates``. ``latest.json`` is overwritten on
    every run, so these rows are the only record of what was forecast on a given day.
    """
    rows = []
    for resort_id, days in forecasts.items():
        upcoming = [d for d in days if d["date"] >= today.isoformat()]
        if not upcoming:
            continue
        row = {"issued": today.isoformat(), "resort_id": resort_id, "target_dates": [d["date"] for d in upcoming]}
        for field in SNAPSHOT_FIELDS:
            row[field] = [d.get(field) for d in upcoming]
        rows.append(row)
    return rows


def append_forecast_snapshot(directory: Path, forecasts: dict[str, list[dict]], today: date) -> bool:
    """Append today's snapshot to the month file. Only the first run of a day is kept, so
    every snapshot is issued at about the same time of day. Returns True when written."""
    path = directory / f"{today:%Y-%m}.jsonl"
    marker = f'"issued":"{today.isoformat()}"'
    if path.exists() and marker in path.read_text(encoding="utf-8"):
        return False
    rows = forecast_snapshot_rows(forecasts, today)
    if not rows:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False, separators=(",", ":")) + "\n")
    return True


def main() -> int:
    now = datetime.now(JST)
    today = now.date()
    resorts = read_json(DATA_DIR / "master" / "resorts.json", [])

    reports, errors = collect_snow(resorts, today)
    forecasts, forecast_errors = collect_forecast(resorts)
    season_snowfall, archive_errors = collect_season_snowfall(resorts, today)
    errors += forecast_errors + archive_errors

    latest = {
        "generated_at": now.isoformat(timespec="seconds"),
        "today": today.isoformat(),
        "resorts": {
            r["id"]: {
                "snow": reports.get(r["id"]),
                "forecast": forecasts.get(r["id"]),
                "season_snowfall": season_snowfall.get(r["id"]),
            }
            for r in resorts
        },
        "errors": errors,
    }
    write_json(DATA_DIR / "latest.json", latest)

    season = season_of(today)
    history_path = DATA_DIR / "history" / f"{season}.json"
    write_json(history_path, merge_history(read_json(history_path, {}), reports, season), compact=True)

    if append_forecast_snapshot(DATA_DIR / "forecasts", forecasts, today):
        print("forecast snapshot appended")

    failed = len(resorts) - len(reports)
    print(f"snow reports: {len(reports)}/{len(resorts)}, forecasts: {len(forecasts)}/{len(resorts)}")
    for error in errors:
        print(f"  error: {error}")
    if not resorts or failed / len(resorts) > MAX_FAILURE_RATIO or not forecasts:
        print("too many failures", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
