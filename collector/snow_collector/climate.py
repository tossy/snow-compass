"""Past snowfall from the Open-Meteo archive (https://open-meteo.com/en/docs/historical-weather-api).

The archive is a weather model, not a measurement. It reads low for heavy-snow mountains,
so the figures are compared with each other (this season against past seasons of the same
resort), never shown as the real amount of snow.

A snowfall season here runs from 1 November. Days are counted from that date, which keeps
the same calendar day at the same offset except after 29 February.
"""

from __future__ import annotations

from datetime import date, timedelta

import requests

ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
TIMEOUT_SECONDS = 60
SEASON_START_MONTH = 11
# 1 November to 31 May in a non-leap year.
SEASON_DAYS = 212


def snow_season_start(day: date) -> date | None:
    """1 November of the snowfall season ``day`` belongs to, or None from June to October."""
    if day.month >= SEASON_START_MONTH:
        return date(day.year, SEASON_START_MONTH, 1)
    start = date(day.year - 1, SEASON_START_MONTH, 1)
    return start if (day - start).days < SEASON_DAYS else None


def fetch_daily_snowfall(
    points: list[tuple[float, float, int | None]], start: date, end: date
) -> list[dict[str, float | None]]:
    """Daily snowfall in cm for several points in one request, as ``{iso date: cm}`` per point."""
    params = {
        "latitude": ",".join(str(p[0]) for p in points),
        "longitude": ",".join(str(p[1]) for p in points),
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "daily": "snowfall_sum",
        "timezone": "Asia/Tokyo",
    }
    if all(p[2] is not None for p in points):
        params["elevation"] = ",".join(str(p[2]) for p in points)

    response = requests.get(ARCHIVE_URL, params=params, timeout=TIMEOUT_SECONDS)
    response.raise_for_status()
    payload = response.json()
    locations = payload if isinstance(payload, list) else [payload]
    if len(locations) != len(points):
        raise ValueError(f"expected {len(points)} locations, got {len(locations)}")
    return [dict(zip(loc["daily"]["time"], loc["daily"]["snowfall_sum"])) for loc in locations]


def season_total(daily: dict[str, float | None], start: date, end: date) -> dict | None:
    """Snowfall from ``start`` to the last day with a value, at most ``end``.

    Returns ``{"from", "to", "total_cm"}``, or None when no day has a value.
    """
    total = 0.0
    last = None
    day = start
    while day <= end:
        value = daily.get(day.isoformat())
        if value is not None:
            total += value
            last = day
        day += timedelta(days=1)
    if last is None:
        return None
    return {"from": start.isoformat(), "to": last.isoformat(), "total_cm": round(total, 1)}


def cumulative_normal(daily: dict[str, float | None], season_starts: list[date]) -> list[float] | None:
    """Mean cumulative snowfall by day of season over several past seasons.

    Item ``i`` is the snowfall from 1 November up to and including day ``i``, averaged over
    the seasons that have data. Returns None when no season has data.
    """
    curves = []
    for start in season_starts:
        values = [daily.get((start + timedelta(days=i)).isoformat()) for i in range(SEASON_DAYS)]
        if all(value is None for value in values):
            continue
        curve, total = [], 0.0
        for value in values:
            total += value or 0.0
            curve.append(total)
        curves.append(curve)
    if not curves:
        return None
    return [round(sum(curve[i] for curve in curves) / len(curves), 1) for i in range(SEASON_DAYS)]
