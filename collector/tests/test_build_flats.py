import math

from snow_collector import build_flats
from snow_collector.build_flats import flat_sections, resample

# A straight run to the south, 1 km long: 0.009 degrees of latitude.
START = [36.0, 138.0]
END = [35.991, 138.0]
M_PER_DEG = 111_320


def south_m(lat: float) -> float:
    return (START[0] - lat) * M_PER_DEG


def slope(deg: float):
    return lambda lat, lon: 2000 - south_m(lat) * math.tan(math.radians(deg))


def test_resample_steps_evenly():
    points = resample([START, END], 20)
    assert len(points) == 51  # 0 m to 1000 m
    assert abs(south_m(points[1][0]) - 20) < 0.01


def test_resample_carries_the_step_over_corners():
    middle = [35.9955, 138.0]
    assert len(resample([START, middle, END], 20)) == 51


def test_steep_run_has_no_flat_section():
    assert flat_sections([START, END], slope(15)) == []


def test_gentle_run_is_one_section():
    sections = flat_sections([START, END], slope(2))
    assert len(sections) == 1
    assert len(sections[0]) == 51


def test_flat_part_in_the_middle_is_found():
    # 15 degrees, level between 400 m and 700 m, then 15 degrees again.
    def elevation(lat, lon):
        d = south_m(lat)
        drop = min(d, 400) + max(0, d - 700)
        return 2000 - drop * math.tan(math.radians(15))

    sections = flat_sections([START, END], elevation)
    assert len(sections) == 1
    first, last = south_m(sections[0][0][0]), south_m(sections[0][-1][0])
    assert 400 <= first <= 460 and 640 <= last <= 700


def test_short_flat_part_is_ignored():
    def elevation(lat, lon):
        d = south_m(lat)
        drop = min(d, 400) + max(0, d - 460)
        return 2000 - drop * math.tan(math.radians(15))

    assert flat_sections([START, END], elevation) == []


def test_add_flats_skips_neighbours_and_areas():
    run = {"line": [START, END], "own": True, "area": False}
    pistes = [run, {**run, "own": False}, {**run, "area": True}]
    assert len(build_flats.add_flats(pistes, slope(2))) == 1
