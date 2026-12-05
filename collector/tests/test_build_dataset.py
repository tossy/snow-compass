from datetime import date

import json

from snow_collector.build_dataset import append_forecast_snapshot, merge_history, season_of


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


def _forecasts():
    return {
        "kagura": [
            {"date": "2026-12-04", "snowfall_cm": 9.0, "gust_max_ms": 5.0},
            {"date": "2026-12-05", "snowfall_cm": 1.0, "gust_max_ms": 12.0},
            {"date": "2026-12-06", "snowfall_cm": 20.0, "gust_max_ms": 8.0},
        ]
    }


def test_forecast_snapshot_keeps_only_today_and_later(tmp_path):
    assert append_forecast_snapshot(tmp_path, _forecasts(), date(2026, 12, 5)) is True
    rows = [json.loads(line) for line in (tmp_path / "2026-12.jsonl").read_text(encoding="utf-8").splitlines()]
    assert len(rows) == 1
    assert rows[0]["issued"] == "2026-12-05"
    assert rows[0]["target_dates"] == ["2026-12-05", "2026-12-06"]
    assert rows[0]["snowfall_cm"] == [1.0, 20.0]
    assert rows[0]["rain_mm"] == [None, None]


def test_forecast_snapshot_is_written_once_per_day(tmp_path):
    append_forecast_snapshot(tmp_path, _forecasts(), date(2026, 12, 5))
    assert append_forecast_snapshot(tmp_path, _forecasts(), date(2026, 12, 5)) is False
    assert append_forecast_snapshot(tmp_path, _forecasts(), date(2026, 12, 6)) is True
    assert len((tmp_path / "2026-12.jsonl").read_text(encoding="utf-8").splitlines()) == 2
