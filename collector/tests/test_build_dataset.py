from datetime import date

from snow_collector.build_dataset import merge_history, season_of


def test_season_of():
    assert season_of(date(2026, 12, 5)) == "2026-2027"
    assert season_of(date(2027, 4, 30)) == "2026-2027"
    assert season_of(date(2027, 9, 1)) == "2027-2028"


def test_merge_history_skips_unreported_days_and_keeps_old_ones():
    history = {"season": "2026-2027", "resorts": {"kagura": {"2026-12-01": 40}}}
    reports = {
        "kagura": [
            {"date": "2026-12-04", "snow_depth_cm": None},
            {"date": "2026-12-05", "snow_depth_cm": 50},
        ]
    }
    merged = merge_history(history, reports, "2026-2027")
    assert merged["resorts"]["kagura"] == {"2026-12-01": 40, "2026-12-05": 50}
