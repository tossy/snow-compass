from datetime import date
from pathlib import Path

import pytest

from snow_collector import surfsnow

FIXTURES = Path(__file__).parent / "fixtures"
TODAY = date(2026, 12, 5)


def load(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def test_snow_history_is_oldest_first_with_seven_days():
    days = surfsnow.parse_snow_history(load("r0028we.htm"), TODAY)
    assert [d["date"] for d in days][0] == "2026-11-29"
    assert [d["date"] for d in days][-1] == "2026-12-05"
    assert len(days) == 7


def test_snow_history_reads_depth_quality_and_status():
    latest = surfsnow.parse_snow_history(load("r0028we.htm"), TODAY)[-1]
    assert latest == {
        "date": "2026-12-05",
        "snow_depth_cm": 30,
        "snow_quality": "パウダースノー",
        "status": "一部滑走可",
    }


def test_unreported_depth_is_none_not_zero():
    days = surfsnow.parse_snow_history(load("r0001we.htm"), TODAY)
    assert all(d["snow_depth_cm"] is None for d in days)
    assert days[-1]["status"] == "オープン前"
    assert days[-1]["snow_quality"] is None


def test_partially_reported_week():
    days = surfsnow.parse_snow_history(load("r0065we.htm"), TODAY)
    assert days[-1]["snow_depth_cm"] == 70
    assert days[-2]["snow_depth_cm"] is None


def test_dates_cross_new_year():
    html = (
        "<table><tr><th>日付</th><td>01/01(FRI)</td><td>12/31(THU)</td></tr>"
        "<tr><th>積雪深 平均(cm)</th><td>120</td><td>110</td></tr></table>"
    )
    days = surfsnow.parse_snow_history(html, date(2027, 1, 1))
    assert [d["date"] for d in days] == ["2026-12-31", "2027-01-01"]
    assert [d["snow_depth_cm"] for d in days] == [110, 120]


def test_missing_table_raises():
    with pytest.raises(surfsnow.ParseError):
        surfsnow.parse_snow_history("<html><body><table><tr><td>x</td></tr></table></body></html>", TODAY)


def test_profile():
    profile = surfsnow.parse_profile(load("r0070s.htm"))
    assert profile["name_ja"] == "かぐらスキー場"
    assert (profile["lat"], profile["lon"]) == (36.89319, 138.77529)
    assert (profile["peak_m"], profile["base_m"]) == (1845, 620)
    assert (profile["course_count"], profile["max_slope_deg"], profile["longest_run_m"]) == (32, 32, 6000)
    assert (profile["beginner_pct"], profile["intermediate_pct"], profile["advanced_pct"]) == (37, 44, 19)
    assert profile["ungroomed_pct"] == 35
    assert profile["lifts"] == {"single": 0, "double": 9, "triple": 0, "quad": 4, "ropeway": 2, "gondola": 1}
