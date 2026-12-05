"""Daily forecast from Open-Meteo (https://open-meteo.com). No API key is needed."""

from __future__ import annotations

import requests

API_URL = "https://api.open-meteo.com/v1/forecast"
TIMEOUT_SECONDS = 30
PAST_DAYS = 2
FORECAST_DAYS = 8

DAILY_FIELDS = {
    "snowfall_sum": "snowfall_cm",
    "rain_sum": "rain_mm",
    "temperature_2m_max": "temp_max_c",
    "temperature_2m_min": "temp_min_c",
    "wind_speed_10m_max": "wind_max_ms",
    "wind_gusts_10m_max": "gust_max_ms",
    "weather_code": "weather_code",
}


def fetch_daily(points: list[tuple[float, float, int | None]]) -> list[list[dict]]:
    """Fetch the daily forecast for several points in one request.

    ``points`` is a list of ``(lat, lon, elevation_m)``. The elevation makes Open-Meteo
    correct temperature (and so the rain/snow split) for the altitude of the slope.
    Returns, per point, a list of days: ``{"date": ..., "snowfall_cm": ..., ...}``.
    """
    params = {
        "latitude": ",".join(str(p[0]) for p in points),
        "longitude": ",".join(str(p[1]) for p in points),
        "daily": ",".join(DAILY_FIELDS),
        "timezone": "Asia/Tokyo",
        "wind_speed_unit": "ms",
        "past_days": PAST_DAYS,
        "forecast_days": FORECAST_DAYS,
    }
    if all(p[2] is not None for p in points):
        params["elevation"] = ",".join(str(p[2]) for p in points)

    response = requests.get(API_URL, params=params, timeout=TIMEOUT_SECONDS)
    response.raise_for_status()
    payload = response.json()
    locations = payload if isinstance(payload, list) else [payload]
    if len(locations) != len(points):
        raise ValueError(f"expected {len(points)} locations, got {len(locations)}")
    return [_to_days(location["daily"]) for location in locations]


def _to_days(daily: dict) -> list[dict]:
    days = []
    for i, day in enumerate(daily["time"]):
        entry = {"date": day}
        for source, target in DAILY_FIELDS.items():
            entry[target] = daily[source][i]
        days.append(entry)
    return days
