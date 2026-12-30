"""Add ``flats`` to ``data/pistes/<resort id>.json``: the gentle sections of each resort's runs.

A section is gentle when the ground along the run drops (or rises) by less than
``FLAT_DEG`` degrees; snowboarders lose speed there and may have to walk. Heights come
from the same open elevation tiles as the 3D map (Mapterhorn, terrarium encoding).

Reads the stored run lines, so OpenStreetMap is not asked again. ``build_pistes`` calls
``add_flats`` too, so freshly built files have the sections from the start.

Usage: uv run python -m snow_collector.build_flats [resort id ...]
"""

from __future__ import annotations

import io
import math
import sys
import time
from collections.abc import Callable

import requests
from PIL import Image

from snow_collector.build_dataset import DATA_DIR, read_json, write_json

TILE_URL = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"
USER_AGENT = "snow-compass personal collector"
TIMEOUT_SECONDS = 30
TILE_INTERVAL_SECONDS = 0.2
# About 8 m per pixel at Japan's latitudes.
ZOOM = 13
TILE_SIZE = 512

# Below this slope a run counts as gentle.
FLAT_DEG = 5.0
# Distance between the points where the height is read along a run.
STEP_M = 20.0
# The slope at a point is measured between the points this far before and after it:
# short bumps and noise in the height data do not count.
HALF_WINDOW_STEPS = 2
# Shorter gentle stretches are not worth a mark.
MIN_FLAT_M = 100.0

Point = list[float]
ElevationAt = Callable[[float, float], float]


def _distance_m(a: Point, b: Point) -> float:
    lat = math.radians((a[0] + b[0]) / 2)
    return math.hypot((b[0] - a[0]) * 111_320, (b[1] - a[1]) * 111_320 * math.cos(lat))


def resample(line: list[Point], step_m: float = STEP_M) -> list[Point]:
    """Points every ``step_m`` metres along ``line``, starting at its first point."""
    points = [line[0]]
    carried = 0.0  # distance walked since the last emitted point
    for a, b in zip(line, line[1:]):
        length = _distance_m(a, b)
        if length == 0:
            continue
        at = step_m - carried
        while at <= length:
            share = at / length
            points.append([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share])
            at += step_m
        carried = (carried + length) % step_m
    return points


def flat_sections(line: list[Point], elevation_at: ElevationAt) -> list[list[Point]]:
    """The stretches of ``line`` with a slope below ``FLAT_DEG``, each at least ``MIN_FLAT_M`` long."""
    points = resample(line)
    if len(points) < 2 * HALF_WINDOW_STEPS + 1:
        return []
    heights = [elevation_at(lat, lon) for lat, lon in points]
    last = len(points) - 1
    gentle = []
    for i in range(len(points)):
        lo, hi = max(0, i - HALF_WINDOW_STEPS), min(last, i + HALF_WINDOW_STEPS)
        slope = math.degrees(math.atan2(abs(heights[hi] - heights[lo]), (hi - lo) * STEP_M))
        gentle.append(slope < FLAT_DEG)

    sections, start = [], None
    for i, flag in enumerate([*gentle, False]):
        if flag and start is None:
            start = i
        elif not flag and start is not None:
            if (i - 1 - start) * STEP_M >= MIN_FLAT_M:
                sections.append([[round(lat, 5), round(lon, 5)] for lat, lon in points[start:i]])
            start = None
    return sections


class Terrain:
    """Heights in metres from terrarium tiles, downloaded on first use and kept in memory."""

    def __init__(self, session: requests.Session | None = None) -> None:
        self.session = session or requests.Session()
        self.tiles: dict[tuple[int, int], object] = {}

    def _tile(self, x: int, y: int):
        if (x, y) not in self.tiles:
            response = self.session.get(
                TILE_URL.format(z=ZOOM, x=x, y=y), headers={"User-Agent": USER_AGENT}, timeout=TIMEOUT_SECONDS
            )
            response.raise_for_status()
            self.tiles[(x, y)] = Image.open(io.BytesIO(response.content)).convert("RGB").load()
            time.sleep(TILE_INTERVAL_SECONDS)
        return self.tiles[(x, y)]

    def _pixel(self, px: int, py: int) -> float:
        red, green, blue = self._tile(px // TILE_SIZE, py // TILE_SIZE)[px % TILE_SIZE, py % TILE_SIZE]
        return red * 256 + green + blue / 256 - 32768

    def elevation_at(self, lat: float, lon: float) -> float:
        """Height at a point, blended from the four pixels around it."""
        world = TILE_SIZE * 2**ZOOM
        x = (lon + 180) / 360 * world - 0.5
        y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * world - 0.5
        x0, y0 = math.floor(x), math.floor(y)
        fx, fy = x - x0, y - y0
        top = self._pixel(x0, y0) * (1 - fx) + self._pixel(x0 + 1, y0) * fx
        bottom = self._pixel(x0, y0 + 1) * (1 - fx) + self._pixel(x0 + 1, y0 + 1) * fx
        return top * (1 - fy) + bottom * fy


def add_flats(pistes: list[dict], elevation_at: ElevationAt) -> list[list[Point]]:
    """Gentle sections of the resort's own runs. Runs mapped as areas have no direction and are skipped."""
    flats: list[list[Point]] = []
    for piste in pistes:
        if piste["own"] and not piste["area"]:
            flats.extend(flat_sections(piste["line"], elevation_at))
    return flats


def main(only: list[str]) -> int:
    terrain = Terrain()
    failed = 0
    for path in sorted((DATA_DIR / "pistes").glob("*.json")):
        if path.name == "index.json" or (only and path.stem not in only):
            continue
        data = read_json(path, {})
        try:
            data["flats"] = add_flats(data["pistes"], terrain.elevation_at)
        except Exception as exc:  # noqa: BLE001 - one failure never stops the run
            failed += 1
            print(f"  error: {path.stem}: {exc}")
            continue
        write_json(path, data, compact=True)
        run_m = sum(
            sum(_distance_m(a, b) for a, b in zip(p["line"], p["line"][1:]))
            for p in data["pistes"]
            if p["own"] and not p["area"]
        )
        flat_m = sum((len(section) - 1) * STEP_M for section in data["flats"])
        print(f"{path.stem}: {len(data['flats'])} gentle sections, {flat_m / 1000:.1f} of {run_m / 1000:.1f} km")
        terrain.tiles.clear()
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
