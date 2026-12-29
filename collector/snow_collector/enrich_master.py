"""Fill ticket price, live camera and access fields of ``data/master/resorts.json``.

Reads three Surf&Snow pages per resort (price, live camera, access). A field that already
has a value is kept, so hand edits win; ``--force`` overwrites with what the pages say.
A page that fails or lacks the value leaves the field ``null``.

Run once per season, prices change every year.

Usage: uv run python -m snow_collector.enrich_master [--force]
"""

from __future__ import annotations

import json
import sys
import time

import requests

from snow_collector import surfsnow
from snow_collector.build_dataset import DATA_DIR, REQUEST_INTERVAL_SECONDS

ACCESS_KEYS = ("car", "train", "bus_contact")


def collect(resort: dict, session: requests.Session) -> dict:
    """Values found on the resort's pages. Keys are missing when the page could not be read."""
    surfsnow_id = resort["surfsnow_id"]
    found: dict = {}

    def page(kind: str) -> str | None:
        try:
            return surfsnow.fetch(surfsnow_id, kind, session)
        except requests.RequestException as error:
            print(f"  {surfsnow_id}{kind}: {error}")
            return None
        finally:
            time.sleep(REQUEST_INTERVAL_SECONDS)

    if (html := page("gc2")) is not None:
        found["day_ticket_jpy"] = surfsnow.parse_day_ticket(html)
    if (html := page("lc")) is not None:
        found["live_camera_url"] = surfsnow.parse_live_camera(html)
    if (html := page("m")) is not None:
        found["access"] = surfsnow.parse_access(html)
        found["bus_tour_url"] = (
            f"{surfsnow.BASE_URL}/{surfsnow_id}bt.htm" if surfsnow.has_bus_tour(html, surfsnow_id) else None
        )
    return found


def merge(resort: dict, found: dict, force: bool) -> None:
    """Copy found values into the resort. An existing value is replaced only with ``force``."""

    def pick(current, new):
        return new if new is not None and (force or current is None) else current

    for key in ("day_ticket_jpy", "live_camera_url", "bus_tour_url"):
        resort[key] = pick(resort.get(key), found.get(key))
    current = resort.get("access") or {}
    new = found.get("access") or {}
    resort["access"] = {key: pick(current.get(key), new.get(key)) for key in ACCESS_KEYS}


def main(force: bool) -> None:
    master_path = DATA_DIR / "master" / "resorts.json"
    resorts = json.loads(master_path.read_text(encoding="utf-8"))
    session = requests.Session()
    for resort in resorts:
        found = collect(resort, session)
        merge(resort, found, force)
        print(
            f"{resort['id']}: ticket={resort['day_ticket_jpy']} camera={'yes' if resort['live_camera_url'] else 'no'} "
            f"train={'yes' if resort['access']['train'] else 'no'} bus_tour={'yes' if resort['bus_tour_url'] else 'no'}"
        )
    master_path.write_text(json.dumps(resorts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main("--force" in sys.argv[1:])
