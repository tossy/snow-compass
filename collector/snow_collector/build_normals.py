"""Build ``data/climate/normals.json``: normal cumulative snowfall per resort and day of season.

Reads the last ten finished seasons at each resort's peak from the Open-Meteo archive.
Run once a year, after a season ends. The site compares this season's snowfall with it.

Usage:
  uv run python -m snow_collector.build_normals             # every resort
  uv run python -m snow_collector.build_normals appi-kogen  # only these; the others keep their curve

A resort whose request fails keeps the curve it already has.
"""

from __future__ import annotations

import sys
import time
from datetime import date, datetime

from snow_collector import climate
from snow_collector.build_dataset import DATA_DIR, JST, read_json, write_json

SEASON_COUNT = 10
# Ten years of daily values per point: keep each request small.
POINTS_PER_REQUEST = 3
REQUEST_INTERVAL_SECONDS = 2.0


def finished_season_starts(today: date) -> list[date]:
    """1 November of the last ``SEASON_COUNT`` seasons that ended before ``today``."""
    last_start_year = today.year - 1 if today.month >= 6 else today.year - 2
    return [date(year, climate.SEASON_START_MONTH, 1) for year in range(last_start_year - SEASON_COUNT + 1, last_start_year + 1)]


def main(only: list[str]) -> int:
    now = datetime.now(JST)
    path = DATA_DIR / "climate" / "normals.json"
    master = read_json(DATA_DIR / "master" / "resorts.json", [])
    resorts = [r for r in master if not only or r["id"] in only]
    starts = finished_season_starts(now.date())
    first, last = starts[0], date(starts[-1].year + 1, 5, 31)

    # Start from the stored curves: a failed or skipped resort keeps its old one.
    known = {r["id"] for r in master}
    normals: dict[str, list[float]] = {k: v for k, v in read_json(path, {}).get("resorts", {}).items() if k in known}
    for i in range(0, len(resorts), POINTS_PER_REQUEST):
        if i:
            time.sleep(REQUEST_INTERVAL_SECONDS)
        chunk = resorts[i : i + POINTS_PER_REQUEST]
        try:
            series = climate.fetch_daily_snowfall([(r["lat"], r["lon"], r["peak_m"]) for r in chunk], first, last)
        except Exception as exc:  # noqa: BLE001 - a failed chunk leaves its resorts out
            print(f"  error: {[r['id'] for r in chunk]}: {exc}")
            continue
        for resort, daily in zip(chunk, series):
            curve = climate.cumulative_normal(daily, starts)
            if curve is not None:
                normals[resort["id"]] = curve
                print(f"{resort['id']}: season total {curve[-1]:.0f}cm")

    write_json(
        path,
        {
            "generated_at": now.isoformat(timespec="seconds"),
            "source": "Open-Meteo archive, daily snowfall at the peak elevation (model data, not measured)",
            "seasons": [f"{start.year}-{start.year + 1}" for start in starts],
            "season_start": "11-01",
            "resorts": {r["id"]: normals[r["id"]] for r in master if r["id"] in normals},
        },
        compact=True,
    )
    print(f"normals: {len(normals)}/{len(master)}")
    return 0 if len(normals) == len(master) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
