"""Parsers and fetcher for Surf&Snow resort pages.

Two pages per resort are used:
- ``r####s.htm``  resort top page: static profile (coordinates, elevation, courses, lifts)
- ``r####we.htm`` weather page: the last 7 days of snow depth, snow quality and status
"""

from __future__ import annotations

import re
from datetime import date, timedelta

import requests
from bs4 import BeautifulSoup

BASE_URL = "https://surfsnow.jp/guide/htm"
USER_AGENT = "Mozilla/5.0 (compatible; snow-compass personal collector)"
TIMEOUT_SECONDS = 20

ROW_DEPTH = "積雪深"
ROW_QUALITY = "雪質"
ROW_STATUS = "ゲレンデ状況"
ROW_DATE = "日付"

LIFT_KEYS = {
    "1人用": "single",
    "2人用": "double",
    "3人用": "triple",
    "4人用": "quad",
    "ロープウェイ": "ropeway",
    "ゴンドラ": "gondola",
}


class ParseError(ValueError):
    """The page does not have the structure the parser expects."""


def fetch(surfsnow_id: str, kind: str, session: requests.Session | None = None) -> str:
    """Download one page. ``kind`` is ``"s"`` (profile) or ``"we"`` (weather)."""
    http = session or requests
    response = http.get(
        f"{BASE_URL}/{surfsnow_id}{kind}.htm",
        headers={"User-Agent": USER_AGENT},
        timeout=TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    response.encoding = "utf-8"
    return response.text


def _to_int(text: str) -> int | None:
    cleaned = text.replace(",", "").replace("+", "").strip()
    match = re.match(r"-?\d+", cleaned)
    return int(match.group()) if match else None


def _text_or_none(text: str) -> str | None:
    text = text.strip()
    return None if text in ("", "-") else text


def _resolve_date(month: int, day: int, today: date) -> date:
    """The table shows month/day only. Pick the year that puts the date closest to today."""
    candidates = []
    for year in (today.year - 1, today.year, today.year + 1):
        try:
            candidates.append(date(year, month, day))
        except ValueError:  # Feb 29 in a non-leap year
            continue
    return min(candidates, key=lambda d: abs((d - today).days))


def parse_snow_history(html: str, today: date) -> list[dict]:
    """Parse the 7-day snow table of a weather page.

    Returns one dict per day, oldest first:
    ``{"date": "2026-12-05", "snow_depth_cm": 50 | None, "snow_quality": str | None, "status": str | None}``
    Values the resort did not report are ``None``, never ``0``.
    """
    soup = BeautifulSoup(html, "html.parser")
    for table in soup.find_all("table"):
        rows: dict[str, list[str]] = {}
        for tr in table.find_all("tr"):
            cells = [c.get_text(" ", strip=True).replace("\xa0", " ") for c in tr.find_all(["th", "td"])]
            if len(cells) >= 2:
                rows[cells[0]] = cells[1:]
        depth_key = next((k for k in rows if k.startswith(ROW_DEPTH)), None)
        if ROW_DATE not in rows or depth_key is None:
            continue

        days = []
        for i, label in enumerate(rows[ROW_DATE]):
            match = re.match(r"(\d{1,2})/(\d{1,2})", label)
            if not match:
                raise ParseError(f"unexpected date label: {label!r}")
            day = _resolve_date(int(match.group(1)), int(match.group(2)), today)

            def cell(key: str | None) -> str:
                values = rows.get(key, []) if key else []
                return values[i] if i < len(values) else ""

            days.append(
                {
                    "date": day.isoformat(),
                    "snow_depth_cm": _to_int(cell(depth_key)),
                    "snow_quality": _text_or_none(cell(ROW_QUALITY)),
                    "status": _text_or_none(cell(ROW_STATUS)),
                }
            )
        if not days:
            raise ParseError("snow table has no day columns")
        days.sort(key=lambda d: d["date"])
        if date.fromisoformat(days[-1]["date"]) > today + timedelta(days=1):
            raise ParseError("snow table dates are in the future")
        return days
    raise ParseError("snow table not found")


def _percent(soup: BeautifulSoup, css_class: str) -> int | None:
    cell = soup.select_one(f".course td.{css_class} strong")
    return _to_int(cell.get_text()) if cell else None


def parse_profile(html: str) -> dict:
    """Parse the static resort profile from a resort top page. Missing values are ``None``."""
    soup = BeautifulSoup(html, "html.parser")
    heading = soup.find("h1")
    coords = re.search(r"maps\?q=(-?[\d.]+),(-?[\d.]+)", html)
    if heading is None or coords is None:
        raise ParseError("resort name or coordinates not found")

    def elevation(css_class: str) -> int | None:
        node = soup.select_one(f".section_elevation .{css_class}")
        return _to_int(node.get_text()) if node else None

    course_values = [dd.get_text(strip=True) for dd in soup.select(".course dl dd")]
    course_values += [""] * (3 - len(course_values))

    lifts: dict[str, int] = {}
    for img in soup.select(".section_elevation table img"):
        key = LIFT_KEYS.get(img.get("alt", ""))
        count_node = img.find_next("p")
        if key and count_node:
            lifts[key] = _to_int(count_node.get_text()) or 0

    return {
        "name_ja": heading.get_text(" ", strip=True),
        "lat": round(float(coords.group(1)), 5),
        "lon": round(float(coords.group(2)), 5),
        "peak_m": elevation("high"),
        "base_m": elevation("base"),
        "course_count": _to_int(course_values[0]),
        "max_slope_deg": _to_int(course_values[1]),
        "longest_run_m": _to_int(course_values[2]),
        "beginner_pct": _percent(soup, "color01"),
        "intermediate_pct": _percent(soup, "color02"),
        "advanced_pct": _percent(soup, "color03"),
        "ungroomed_pct": _percent(soup, "color06"),
        "lifts": lifts,
    }
