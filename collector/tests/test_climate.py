from datetime import date

from snow_collector import climate
from snow_collector.build_normals import finished_season_starts
from snow_collector.build_pistes import to_features


def test_snow_season_start():
    assert climate.snow_season_start(date(2026, 12, 29)) == date(2026, 11, 1)
    assert climate.snow_season_start(date(2027, 3, 1)) == date(2026, 11, 1)
    assert climate.snow_season_start(date(2027, 5, 31)) == date(2026, 11, 1)
    assert climate.snow_season_start(date(2027, 6, 15)) is None
    assert climate.snow_season_start(date(2026, 10, 31)) is None


def test_season_total_stops_at_the_last_day_with_a_value():
    daily = {"2026-11-01": 2.0, "2026-11-02": None, "2026-11-03": 5.5, "2026-11-04": None}
    total = climate.season_total(daily, date(2026, 11, 1), date(2026, 11, 4))
    assert total == {"from": "2026-11-01", "to": "2026-11-03", "total_cm": 7.5}
    assert climate.season_total({}, date(2026, 11, 1), date(2026, 11, 4)) is None


def test_cumulative_normal_is_the_mean_of_the_seasons_with_data():
    daily = {"2024-11-01": 10.0, "2024-11-02": 0.0, "2025-11-01": 0.0, "2025-11-02": 4.0}
    starts = [date(2023, 11, 1), date(2024, 11, 1), date(2025, 11, 1)]  # 2023 has no data
    curve = climate.cumulative_normal(daily, starts)
    assert len(curve) == climate.SEASON_DAYS
    assert curve[0] == 5.0  # (10 + 0) / 2
    assert curve[1] == 7.0  # (10 + 4) / 2
    assert curve[-1] == 7.0
    assert climate.cumulative_normal({}, starts) is None


def test_finished_seasons_exclude_the_running_one():
    starts = finished_season_starts(date(2026, 12, 29))
    assert len(starts) == 10
    assert starts[-1] == date(2025, 11, 1)
    assert finished_season_starts(date(2027, 4, 1))[-1] == date(2025, 11, 1)
    assert finished_season_starts(date(2027, 6, 1))[-1] == date(2026, 11, 1)


def test_overpass_ways_become_pistes_and_lifts():
    geometry = [{"lat": 36.123456, "lon": 138.1}, {"lat": 36.2, "lon": 138.2}]
    elements = [
        {"tags": {"piste:type": "downhill", "piste:difficulty": "easy", "name": "A"}, "geometry": geometry},
        {"tags": {"aerialway": "gondola"}, "geometry": geometry},
        {"tags": {"aerialway": "station"}, "geometry": geometry},
        {"tags": {"piste:type": "downhill"}, "geometry": geometry[:1]},
    ]
    pistes, lifts, area_name = to_features(elements)
    line = [[36.12346, 138.1], [36.2, 138.2]]
    assert pistes == [{"name": "A", "difficulty": "easy", "area": False, "line": line, "own": True}]
    assert lifts == [{"name": None, "type": "gondola", "seats": None, "line": line, "own": True}]
    assert area_name is None


def _way(tags, points):
    return {"tags": tags, "geometry": [{"lat": lat, "lon": lon} for lat, lon in points]}


def test_runs_inside_the_resort_outline_are_marked_own():
    square = [(36.0, 138.0), (36.0, 138.1), (36.1, 138.1), (36.1, 138.0), (36.0, 138.0)]
    elements = [
        _way({"landuse": "winter_sports", "name": "テストスキー場"}, square),
        _way({"piste:type": "downhill", "name": "in"}, [(36.02, 138.02), (36.05, 138.05)]),
        _way({"piste:type": "downhill", "name": "out"}, [(36.3, 138.3), (36.31, 138.31)]),
        _way({"aerialway": "chair_lift", "name": "base outside"}, [(35.99, 138.05), (36.05, 138.05)]),
    ]
    pistes, lifts, area_name = to_features(elements, [36.05, 138.05], "テスト")
    assert area_name == "テストスキー場"
    assert {p["name"]: p["own"] for p in pistes} == {"in": True, "out": False}
    assert lifts[0]["own"] is True


def test_outline_is_found_by_name_when_the_point_is_outside():
    far_square = [(36.5, 138.5), (36.5, 138.6), (36.6, 138.6), (36.6, 138.5), (36.5, 138.5)]
    elements = [
        _way({"landuse": "winter_sports", "name": "かぐらスキー場"}, far_square),
        _way({"piste:type": "downhill"}, [(36.52, 138.52), (36.55, 138.55)]),
    ]
    pistes, _, area_name = to_features(elements, [36.0, 138.0], "かぐらスキー場")
    assert area_name == "かぐらスキー場"
    assert pistes[0]["own"] is True


def test_several_outlines_can_belong_to_one_resort():
    def square(lat):
        return [(lat, 138.0), (lat, 138.1), (lat + 0.1, 138.1), (lat + 0.1, 138.0), (lat, 138.0)]

    elements = [
        _way({"landuse": "winter_sports", "name": "北エリア"}, square(36.4)),
        _way({"landuse": "winter_sports", "name": "南エリア"}, square(36.0)),
        _way({"landuse": "winter_sports", "name": "よそのスキー場"}, square(36.8)),
        _way({"piste:type": "downhill", "name": "north"}, [(36.42, 138.02), (36.45, 138.05)]),
        _way({"piste:type": "downhill", "name": "south"}, [(36.02, 138.02), (36.05, 138.05)]),
        _way({"piste:type": "downhill", "name": "other"}, [(36.82, 138.02), (36.85, 138.05)]),
    ]
    pistes, _, area_name = to_features(elements, [36.05, 138.05], "テスト", ["北エリア", "南エリア"])
    assert area_name == "北エリア・南エリア"
    assert {p["name"]: p["own"] for p in pistes} == {"north": True, "south": True, "other": False}


def test_runs_in_no_outline_can_be_claimed():
    square = [(36.0, 138.0), (36.0, 138.1), (36.1, 138.1), (36.1, 138.0), (36.0, 138.0)]
    other = [(36.5, 138.5), (36.5, 138.6), (36.6, 138.6), (36.6, 138.5), (36.5, 138.5)]
    elements = [
        _way({"landuse": "winter_sports", "name": "テストスキー場"}, square),
        _way({"landuse": "winter_sports", "name": "よそ"}, other),
        _way({"piste:type": "downhill", "name": "unmapped part"}, [(36.2, 138.2), (36.21, 138.21)]),
        _way({"piste:type": "downhill", "name": "neighbour"}, [(36.52, 138.52), (36.55, 138.55)]),
    ]
    pistes, _, _ = to_features(elements, [36.05, 138.05], "テスト", claim_unoutlined=True)
    assert {p["name"]: p["own"] for p in pistes} == {"unmapped part": True, "neighbour": False}
    pistes, _, _ = to_features(elements, [36.05, 138.05], "テスト")
    assert {p["name"]: p["own"] for p in pistes} == {"unmapped part": False, "neighbour": False}
