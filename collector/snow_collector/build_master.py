"""One-time bootstrap of ``data/master/resorts.json``.

Merges the Airtable export (names, official URLs) with the profile parsed from each
resort's Surf&Snow top page, then adds car travel times from every origin in
``data/master/origins.json`` using the public OSRM demo server.

After the bootstrap, ``resorts.json`` is the source of truth and is edited by hand.
Running this again overwrites it.

Usage: uv run python -m snow_collector.build_master <airtable_export.csv>
"""

from __future__ import annotations

import csv
import json
import re
import statistics
import sys
import time
from pathlib import Path

import requests

from snow_collector import surfsnow

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
OSRM_TABLE_URL = "https://router.project-osrm.org/table/v1/driving"
REQUEST_INTERVAL_SECONDS = 1.0
# Driving from Kanto to Hokkaido is not a realistic day plan; leave those times empty.
NO_DRIVE_PREFECTURES = {"北海道"}

# Corrections for values that neither source has, or has wrong.
OVERRIDES = {
    "r0275": {"id": "nekoma-mountain", "name_ja": "星野リゾート ネコマ マウンテン", "name_en": "Nekoma Mountain"},
    "r0177": {"peak_m": 1661, "base_m": 780},
}


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def to_number(text: str) -> int | None:
    text = (text or "").strip()
    return int(float(text)) if re.fullmatch(r"\d+(\.\d+)?", text) else None


def load_export(path: Path) -> dict[str, dict]:
    """Airtable rows keyed by Surf&Snow id. The first row wins when two rows share a page."""
    rows: dict[str, dict] = {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            match = re.search(r"(r\d+)s\.htm", row["Surf&Snow URL"])
            if match:
                rows.setdefault(match.group(1), row)
    return rows


def build_resort(surfsnow_id: str, row: dict, profile: dict) -> dict:
    lifts = profile.pop("lifts")
    resort = {
        "id": slugify(row["Name"]),
        "surfsnow_id": surfsnow_id,
        "name_ja": row["Resort Name JP"].strip(),
        "name_en": row["Name"].strip(),
        "prefecture": row["都道府県"].strip(),
        **{k: v for k, v in profile.items() if k != "name_ja"},
        "lifts": lifts,
        "has_gondola": (lifts.get("gondola", 0) + lifts.get("ropeway", 0)) > 0,
        "day_ticket_jpy": to_number(row["1 Day Ticket (JPY)"]),
        "powder_pick": row["Powder"].strip() == "checked",
        "official_url": row["Ski Resort URL"].strip() or None,
        "surfsnow_url": f"{surfsnow.BASE_URL}/{surfsnow_id}s.htm",
        "drive_minutes": {},
    }
    for key, fallback in (("peak_m", "Peak (m)"), ("base_m", "Base (m)"), ("longest_run_m", "Longest (m)")):
        if resort[key] is None:
            resort[key] = to_number(row[fallback])
    resort.update(OVERRIDES.get(surfsnow_id, {}))
    return resort


def osrm_minutes(origins: list[dict], resorts: list[dict]) -> list[list[float | None]]:
    points = [(o["lon"], o["lat"]) for o in origins] + [(r["lon"], r["lat"]) for r in resorts]
    coords = ";".join(f"{lon},{lat}" for lon, lat in points)
    params = {
        "sources": ";".join(str(i) for i in range(len(origins))),
        "destinations": ";".join(str(i) for i in range(len(origins), len(points))),
        "annotations": "duration",
    }
    response = requests.get(f"{OSRM_TABLE_URL}/{coords}", params=params, timeout=60)
    response.raise_for_status()
    return [[None if s is None else s / 60 for s in row] for row in response.json()["durations"]]


def add_drive_minutes(resorts: list[dict], origins: list[dict], export: dict[str, dict]) -> float:
    """Fill ``drive_minutes``. OSRM ignores traffic and winter roads, so its times are scaled
    by the median ratio to the hand-checked times from Shinjuku in the Airtable export."""
    matrix = osrm_minutes(origins, resorts)
    shinjuku = next(i for i, o in enumerate(origins) if o["id"] == "shinjuku")
    ratios = []
    for j, resort in enumerate(resorts):
        known = to_number(export[resort["surfsnow_id"]]["Time from Shinjuku (Car)"])
        if known and matrix[shinjuku][j]:
            ratios.append(known / matrix[shinjuku][j])
    scale = statistics.median(ratios) if ratios else 1.0

    for j, resort in enumerate(resorts):
        if resort["prefecture"] in NO_DRIVE_PREFECTURES:
            continue
        for i, origin in enumerate(origins):
            minutes = matrix[i][j]
            if minutes is not None:
                resort["drive_minutes"][origin["id"]] = int(round(minutes * scale / 5) * 5)
    return scale


def main(export_path: str) -> None:
    export = load_export(Path(export_path))
    origins = json.loads((DATA_DIR / "master" / "origins.json").read_text(encoding="utf-8"))
    session = requests.Session()

    resorts = []
    for surfsnow_id, row in export.items():
        profile = surfsnow.parse_profile(surfsnow.fetch(surfsnow_id, "s", session))
        resorts.append(build_resort(surfsnow_id, row, profile))
        print(f"profile ok: {surfsnow_id} {resorts[-1]['name_ja']}")
        time.sleep(REQUEST_INTERVAL_SECONDS)

    scale = add_drive_minutes(resorts, origins, export)
    print(f"drive time scale vs OSRM: {scale:.2f}")

    resorts.sort(key=lambda r: (r["prefecture"], r["id"]))
    out = DATA_DIR / "master" / "resorts.json"
    out.write_text(json.dumps(resorts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(resorts)} resorts to {out}")


if __name__ == "__main__":
    main(sys.argv[1])
