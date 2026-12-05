"""Add resorts to ``data/master/resorts.json`` without touching the existing entries.

Reads the profile from the Surf&Snow top page and computes car travel times from every
origin. Fields the page does not have (``official_url``, ``day_ticket_jpy``) stay ``null``
and are filled in by hand.

Usage:
  uv run python -m snow_collector.add_resorts 長野県 r0041:hakuba-goryu:"Hakuba Goryu" [more ...]
"""

from __future__ import annotations

import json
import sys
import time

import requests

from snow_collector import surfsnow
from snow_collector.build_master import DATA_DIR, NO_DRIVE_PREFECTURES, REQUEST_INTERVAL_SECONDS, osrm_minutes

# Ratio of hand-checked drive times to OSRM times, measured when the master was first built.
DRIVE_TIME_SCALE = 0.92


def main(prefecture: str, specs: list[str]) -> None:
    master_path = DATA_DIR / "master" / "resorts.json"
    resorts = json.loads(master_path.read_text(encoding="utf-8"))
    origins = json.loads((DATA_DIR / "master" / "origins.json").read_text(encoding="utf-8"))
    known = {r["surfsnow_id"] for r in resorts} | {r["id"] for r in resorts}
    session = requests.Session()

    added = []
    for spec in specs:
        surfsnow_id, resort_id, name_en = spec.split(":", 2)
        if surfsnow_id in known or resort_id in known:
            print(f"skip (already in master): {spec}")
            continue
        profile = surfsnow.parse_profile(surfsnow.fetch(surfsnow_id, "s", session))
        lifts = profile.pop("lifts")
        added.append(
            {
                "id": resort_id,
                "surfsnow_id": surfsnow_id,
                "name_ja": profile.pop("name_ja"),
                "name_en": name_en,
                "prefecture": prefecture,
                **profile,
                "lifts": lifts,
                "has_gondola": (lifts.get("gondola", 0) + lifts.get("ropeway", 0)) > 0,
                "day_ticket_jpy": None,
                "powder_pick": False,
                "official_url": None,
                "surfsnow_url": f"{surfsnow.BASE_URL}/{surfsnow_id}s.htm",
                "drive_minutes": {},
            }
        )
        print(f"profile ok: {surfsnow_id} {added[-1]['name_ja']}")
        time.sleep(REQUEST_INTERVAL_SECONDS)

    if added and prefecture not in NO_DRIVE_PREFECTURES:
        matrix = osrm_minutes(origins, added)
        for j, resort in enumerate(added):
            for i, origin in enumerate(origins):
                if matrix[i][j] is not None:
                    resort["drive_minutes"][origin["id"]] = int(round(matrix[i][j] * DRIVE_TIME_SCALE / 5) * 5)

    resorts = sorted(resorts + added, key=lambda r: (r["prefecture"], r["id"]))
    master_path.write_text(json.dumps(resorts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"added {len(added)}, total {len(resorts)}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
