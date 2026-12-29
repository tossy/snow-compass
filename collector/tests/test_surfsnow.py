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


def test_day_ticket_is_the_adult_price_of_the_first_one_day_ticket():
    assert surfsnow.parse_day_ticket(load("r0070gc2.htm")) == 8500


def test_day_ticket_is_none_without_a_price_table():
    assert surfsnow.parse_day_ticket("<table><tr><td>1日券</td><td>5,000円</td></tr></table>") is None


def test_live_camera_url():
    assert surfsnow.parse_live_camera(load("r0070lc.htm")) == "https://www.princehotels.co.jp/ski/kagura/livecamera/"
    assert surfsnow.parse_live_camera("<p>no camera</p>") is None


def test_access_reads_car_train_and_bus_operator():
    access = surfsnow.parse_access(load("r0070m.htm"))
    assert "湯沢IC" in access["car"]
    assert "積雪情報" not in access["car"]
    assert "越後湯沢駅下車→バス20分" in access["train"]
    assert access["bus_contact"].startswith("南越後観光バス")


def test_bus_tour_link_is_detected():
    assert surfsnow.has_bus_tour(load("r0070m.htm"), "r0070")
    assert not surfsnow.has_bus_tour(load("r0070gc2.htm"), "r0070")


def price_table(name: str, adult: str) -> str:
    return (
        '<table class="LiftPrice"><tr><th></th><th>利用時間</th><th>大人</th></tr>'
        f"<tr><td>{name}</td><td></td><td>{adult}</td></tr></table>"
    )


@pytest.mark.parametrize(
    ("name", "adult", "expected"),
    [
        ("苗場エリア1日券", "¥9,800", 9800),
        ("１日入場券＋", "5,800円", 5800),
        ("1日券", "平日　¥5,800 土曜・特定日　¥6,800", 6800),
        ("白馬八方尾根　リフト券", "初滑り券6,400円 1日券円9,800円 2日券円19,000円", 9800),
        ("ナイター券", "4,900円", None),
        ("1日券", "①9,400円 ②9,800円 ④7,000円", 9800),
    ],
)
def test_day_ticket_price_formats(name, adult, expected):
    assert surfsnow.parse_day_ticket(price_table(name, adult)) == expected


def test_day_ticket_skips_early_season_price_when_a_regular_one_exists():
    html = (
        '<table class="LiftPrice"><tr><th></th><th>大人</th></tr>'
        "<tr><td>初すべりリフト1日券</td><td>4,900円</td></tr>"
        "<tr><td>リフト1日券</td><td>6,500円</td></tr></table>"
    )
    assert surfsnow.parse_day_ticket(html) == 6500
    only_early = html.replace("<tr><td>リフト1日券</td><td>6,500円</td></tr>", "")
    assert surfsnow.parse_day_ticket(only_early) == 4900
