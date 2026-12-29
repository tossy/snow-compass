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


_PRICE = re.compile(r"¥\s*([\d,]{3,})|([\d,]{3,})\s*円")
_INLINE_DAY_TICKET = re.compile(r"1日券\D{0,3}?([\d,]{3,})\s*円")
# Early-season and other discounted tickets are skipped when a regular one is listed.
_SPECIAL_TICKET = re.compile(r"初すべり|初滑り|春|割引|早割")
# Full-width digits and signs only. NFKC would also turn "④7,000円" into "47,000円".
_HALF_WIDTH = str.maketrans("０１２３４５６７８９，￥", "0123456789,¥")


def _yen(text: str) -> int:
    return int(text.replace(",", ""))


def parse_day_ticket(html: str) -> int | None:
    """Adult price in yen of the resort's own one-day ticket, from a price page (``gc2``).

    The first row named "…1日…" wins; resorts list their own ticket before shared-area passes.
    Early-season and discount rows are passed over when a regular row exists.
    When the row has several prices (weekday / weekend / peak), the highest is returned.
    Some resorts put every ticket in one cell ("1日券 9,800円 2日券 …"); that is the fallback.
    """
    soup = BeautifulSoup(html, "html.parser")
    table = soup.select_one("table.LiftPrice")
    if table is None:
        return None
    rows = [[c.get_text(" ", strip=True).translate(_HALF_WIDTH) for c in tr.find_all(["th", "td"])] for tr in table.find_all("tr")]
    if not rows or "大人" not in rows[0]:
        return None
    adult = rows[0].index("大人")
    body = [cells for cells in rows[1:] if len(cells) > adult]
    day_rows = [cells for cells in body if "1日" in cells[0] and _PRICE.search(cells[adult])]
    regular = [cells for cells in day_rows if not _SPECIAL_TICKET.search(cells[0])]
    for cells in regular or day_rows:
        return max(_yen(a or b) for a, b in _PRICE.findall(cells[adult]))
    for cells in body:
        match = _INLINE_DAY_TICKET.search(cells[adult])
        if match:
            return _yen(match.group(1))
    return None


def parse_live_camera(html: str) -> str | None:
    """External live camera URL from a live camera page (``lc``)."""
    link = BeautifulSoup(html, "html.parser").select_one(".livecamera-image a[href]")
    href = link["href"].strip() if link else ""
    return href if href.startswith("http") else None


def _cell_text(cell) -> str | None:
    for link in cell.find_all("a"):
        link.decompose()
    lines = [line.strip() for line in cell.get_text("\n").splitlines()]
    return "\n".join(line for line in lines if line) or None


def parse_access(html: str) -> dict:
    """Car and train directions and the local bus operator from an access page (``m``)."""
    soup = BeautifulSoup(html, "html.parser")
    access: dict[str, str | None] = {"car": None, "train": None, "bus_contact": None}
    for table_id, labels in (("access", {"車": "car", "電車": "train"}), ("accessInfo", {"バス": "bus_contact"})):
        for tr in soup.select(f"table#{table_id} tr"):
            cells = tr.find_all("td")
            if len(cells) < 2:
                continue
            key = labels.get(cells[0].get_text(strip=True))
            if key and access[key] is None:
                access[key] = _cell_text(cells[1])
    return access


def has_bus_tour(html: str, surfsnow_id: str) -> bool:
    """True when the page menu links to the resort's bus tour page (``bt``)."""
    return f"{surfsnow_id}bt.htm" in html
