"""Build ``data/pistes/<resort id>.json``: downhill runs and lifts around each resort.

The lines come from OpenStreetMap through the Overpass API (data © OpenStreetMap
contributors, ODbL). Everything within ``RADIUS_M`` of the resort's coordinates is kept,
so neighbouring resorts that share a mountain appear on each other's map. Where
OpenStreetMap has the outline of the ski area (``landuse=winter_sports``), runs and lifts
inside it are marked ``own`` so the map can set them apart from the neighbours'.

Run when resorts are added or once a season; runs and lifts rarely change.

Usage: uv run python -m snow_collector.build_pistes [resort id ...]
"""

from __future__ import annotations

import math
import sys
import time
from datetime import datetime

import requests

from snow_collector import build_flats
from snow_collector.build_dataset import DATA_DIR, JST, read_json, write_json

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
USER_AGENT = "snow-compass personal collector"
RADIUS_M = 5000
TIMEOUT_SECONDS = 90
REQUEST_INTERVAL_SECONDS = 5.0
RETRIES = 3
# Lift parts that are points or buildings, not lines to draw.
NOT_A_LIFT = {"station", "pylon", "goods"}
# An outline that does not contain the resort's point still counts when it is this close.
NEAR_OUTLINE_M = 1500
# A run belongs to the area when at least half of its points are inside.
OWN_SHARE = 0.5

# Resorts that OpenStreetMap maps as several outlines: every outline whose name contains
# one of these strings belongs to the resort.
AREA_NAME_PARTS = {
    "kagura-ski-resort": ["みつまたエリア", "かぐらエリア", "田代エリア"],
    # The central area ticket: Sun Valley to Ichinose, without Yakebitai and Okushiga.
    "shiga-kogen": [
        "サンバレー", "丸池", "蓮池", "ジャイアント", "発哺ブナ平", "西館山", "東館山",
        "高天ヶ原", "タンネの森", "一の瀬", "寺小屋",
    ],
}
# Resorts whose outlines in OpenStreetMap miss part of the mountain (Kagura: no outline for
# Tashiro). There, a run that lies in no other resort's outline also counts as the resort's.
CLAIM_UNOUTLINED = {"kagura-ski-resort"}
# Resorts that reach further than ``RADIUS_M`` from their coordinates (Kagura: Tashiro).
RADIUS_OVERRIDES_M = {"kagura-ski-resort": 8000}

Point = list[float]


def query(lat: float, lon: float, radius_m: int = RADIUS_M) -> str:
    around = f"(around:{radius_m},{lat},{lon})"
    return (
        "[out:json][timeout:60];("
        f'way["piste:type"="downhill"]{around};way["aerialway"]{around};way["landuse"="winter_sports"]{around};'
        ");out geom;"
    )


def _distance_m(a: Point, b: Point) -> float:
    """Distance between two [lat, lon] points; flat-earth is fine over a few km."""
    dlat = (a[0] - b[0]) * 111_320
    dlon = (a[1] - b[1]) * 111_320 * math.cos(math.radians(a[0]))
    return math.hypot(dlat, dlon)


def inside(point: Point, ring: list[Point]) -> bool:
    """Ray casting: is the [lat, lon] point inside the closed ring?"""
    lat, lon = point
    result = False
    for (lat1, lon1), (lat2, lon2) in zip(ring, ring[1:] + ring[:1]):
        if (lat1 > lat) != (lat2 > lat) and lon < (lon2 - lon1) * (lat - lat1) / (lat2 - lat1) + lon1:
            result = not result
    return result


def pick_area(outlines: list[dict], resort_point: Point, resort_name: str) -> dict | None:
    """The ski-area outline of this resort: the one around its point, else one with its
    name, else the nearest one within ``NEAR_OUTLINE_M``."""
    for outline in outlines:
        if inside(resort_point, outline["ring"]):
            return outline
    for outline in outlines:
        name = outline["name"] or ""
        if name and (name in resort_name or resort_name in name):
            return outline
    nearest = min(
        outlines, key=lambda o: min(_distance_m(resort_point, p) for p in o["ring"]), default=None
    )
    if nearest and min(_distance_m(resort_point, p) for p in nearest["ring"]) <= NEAR_OUTLINE_M:
        return nearest
    return None


def to_features(
    elements: list[dict],
    resort_point: Point | None = None,
    resort_name: str = "",
    area_name_parts: list[str] | None = None,
    claim_unoutlined: bool = False,
) -> tuple[list[dict], list[dict], str | None]:
    """Split Overpass ways into pistes and lifts with ``[lat, lon]`` lines.

    Returns ``(pistes, lifts, area_name)``. Each feature has ``own``: inside this resort's
    outline, or one of the outlines named by ``area_name_parts``. Without an outline
    everything is ``own`` and ``area_name`` is None. With ``claim_unoutlined``, a feature
    that touches no other resort's outline is ``own`` too.
    """
    pistes, lifts, outlines = [], [], []
    for element in elements:
        tags = element.get("tags", {})
        line = [[round(p["lat"], 5), round(p["lon"], 5)] for p in element.get("geometry", [])]
        if len(line) < 2:
            continue
        if tags.get("landuse") == "winter_sports":
            if len(line) >= 4 and line[0] == line[-1]:
                outlines.append({"name": tags.get("name"), "ring": line})
            continue
        name = tags.get("name") or tags.get("piste:name") or None
        if tags.get("piste:type") == "downhill":
            pistes.append(
                {
                    "name": name,
                    "difficulty": tags.get("piste:difficulty"),
                    # A closed way tagged as an area is a wide slope, drawn filled.
                    "area": tags.get("area") == "yes" and line[0] == line[-1],
                    "line": line,
                }
            )
        elif tags.get("aerialway") and tags["aerialway"] not in NOT_A_LIFT:
            occupancy = tags.get("aerialway:occupancy", "")
            # ``seats``: people per chair or cabin, when OpenStreetMap has it.
            lifts.append({"name": name, "type": tags["aerialway"], "seats": int(occupancy) if occupancy.isdigit() else None, "line": line})

    areas = [o for o in outlines if any(part in (o["name"] or "") for part in area_name_parts or [])]
    if not areas and resort_point:
        area = pick_area(outlines, resort_point, resort_name)
        areas = [area] if area else []

    others = [o for o in outlines if o not in areas]

    def in_areas(point: Point) -> bool:
        return any(inside(point, area["ring"]) for area in areas)

    def unclaimed(line: list[Point]) -> bool:
        return claim_unoutlined and not any(inside(p, other["ring"]) for p in line for other in others)

    for piste in pistes:
        share = sum(in_areas(p) for p in piste["line"]) / len(piste["line"]) if areas else 1
        piste["own"] = share >= OWN_SHARE or unclaimed(piste["line"])
    for lift in lifts:
        # A lift often starts at a base station just outside the outline.
        lift["own"] = (any(in_areas(p) for p in lift["line"]) if areas else True) or unclaimed(lift["line"])
    return pistes, lifts, "・".join(area["name"] or "?" for area in areas) or None


def fetch(lat: float, lon: float, session: requests.Session, radius_m: int = RADIUS_M) -> list[dict]:
    for attempt in range(RETRIES):
        response = session.post(
            OVERPASS_URL, data={"data": query(lat, lon, radius_m)}, headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_SECONDS
        )
        # Overpass answers 429 / 504 when busy; wait and try again.
        if response.status_code in (429, 504) and attempt < RETRIES - 1:
            time.sleep(30)
            continue
        response.raise_for_status()
        return response.json()["elements"]
    return []


def main(only: list[str]) -> int:
    resorts = read_json(DATA_DIR / "master" / "resorts.json", [])
    index_path = DATA_DIR / "pistes" / "index.json"
    index = read_json(index_path, {})
    session = requests.Session()
    terrain = build_flats.Terrain(session)
    failed = 0
    for resort in resorts:
        if only and resort["id"] not in only:
            continue
        radius_m = RADIUS_OVERRIDES_M.get(resort["id"], RADIUS_M)
        try:
            pistes, lifts, area_name = to_features(
                fetch(resort["lat"], resort["lon"], session, radius_m),
                [resort["lat"], resort["lon"]],
                resort["name_ja"],
                AREA_NAME_PARTS.get(resort["id"]),
                resort["id"] in CLAIM_UNOUTLINED,
            )
        except Exception as exc:  # noqa: BLE001 - one failing resort does not stop the rest
            failed += 1
            print(f"  error: {resort['id']}: {exc}")
            time.sleep(REQUEST_INTERVAL_SECONDS)
            continue
        try:
            flats = build_flats.add_flats(pistes, terrain.elevation_at)
        except Exception as exc:  # noqa: BLE001 - the map works without the gentle sections
            print(f"  no gentle sections: {resort['id']}: {exc}")
            flats = []
        terrain.tiles.clear()
        write_json(
            DATA_DIR / "pistes" / f"{resort['id']}.json",
            {
                "resort_id": resort["id"],
                "generated_at": datetime.now(JST).isoformat(timespec="seconds"),
                "source": "© OpenStreetMap contributors (ODbL)",
                "radius_m": radius_m,
                # Name of the OpenStreetMap ski-area outline used to mark ``own``, or null.
                "area_name": area_name,
                "pistes": pistes,
                "lifts": lifts,
                # Stretches of own runs with a slope below ``build_flats.FLAT_DEG`` degrees.
                "flats": flats,
            },
            compact=True,
        )
        own = sum(p["own"] for p in pistes)
        index[resort["id"]] = {"pistes": own, "lifts": sum(lift["own"] for lift in lifts), "nearby_pistes": len(pistes) - own}
        print(f"{resort['id']}: {own} own pistes of {len(pistes)}, area: {area_name}")
        time.sleep(REQUEST_INTERVAL_SECONDS)
    write_json(index_path, dict(sorted(index.items())))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
