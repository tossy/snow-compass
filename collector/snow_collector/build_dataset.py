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

from snow_collector import open_meteo, surfsnow

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
JST = timezone(timedelta(hours=9))
REQUEST_INTERVAL_SECONDS = 1.0
MAX_FAILURE_RATIO = 0.3
SEASON_START_MONTH = 9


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


def collect_forecast(resorts: list[dict]) -> tuple[dict[str, list[dict]], list[dict]]:
    """Forecast at the peak (snowfall, wind) joined with base temperatures (snow quality)."""
    try:
        peak = open_meteo.fetch_daily([(r["lat"], r["lon"], r["peak_m"]) for r in resorts])
        base = open_meteo.fetch_daily([(r["lat"], r["lon"], r["base_m"]) for r in resorts])
    except Exception as exc:  # noqa: BLE001
        return {}, [{"resort_id": None, "source": "open_meteo", "message": str(exc)}]

    forecasts = {}
    for resort, peak_days, base_days in zip(resorts, peak, base):
        base_by_date = {d["date"]: d for d in base_days}
        days = []
        for day in peak_days:
            at_base = base_by_date.get(day["date"], {})
            days.append(
                {
                    **day,
                    "base_temp_max_c": at_base.get("temp_max_c"),
                    "base_temp_min_c": at_base.get("temp_min_c"),
                    "base_rain_mm": at_base.get("rain_mm"),
                }
            )
        forecasts[resort["id"]] = days
    return forecasts, []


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


def main() -> int:
    now = datetime.now(JST)
    today = now.date()
    resorts = read_json(DATA_DIR / "master" / "resorts.json", [])

    reports, errors = collect_snow(resorts, today)
    forecasts, forecast_errors = collect_forecast(resorts)
    errors += forecast_errors

    latest = {
        "generated_at": now.isoformat(timespec="seconds"),
        "today": today.isoformat(),
        "resorts": {
            r["id"]: {"snow": reports.get(r["id"]), "forecast": forecasts.get(r["id"])} for r in resorts
        },
        "errors": errors,
    }
    write_json(DATA_DIR / "latest.json", latest)

    season = season_of(today)
    history_path = DATA_DIR / "history" / f"{season}.json"
    write_json(history_path, merge_history(read_json(history_path, {}), reports, season), compact=True)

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
