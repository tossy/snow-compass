import pytest
import requests

from snow_collector import open_meteo


class FakeResponse:
    def __init__(self, status_code=200, payload=None):
        self.status_code = status_code
        self._payload = payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))

    def json(self):
        return self._payload


def daily_payload():
    daily = {"time": ["2027-01-01"], **{field: [1] for field in open_meteo.DAILY_FIELDS}}
    return {"daily": daily}


@pytest.fixture(autouse=True)
def no_wait(monkeypatch):
    monkeypatch.setattr(open_meteo.time, "sleep", lambda seconds: None)


def answer_with(monkeypatch, answers):
    calls = []

    def fake_get(url, params, timeout):
        calls.append(params)
        answer = answers[len(calls) - 1]
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(open_meteo.requests, "get", fake_get)
    return calls


def test_fetch_daily_retries_after_a_timeout(monkeypatch):
    calls = answer_with(monkeypatch, [requests.ReadTimeout("slow"), FakeResponse(503), FakeResponse(200, daily_payload())])

    days = open_meteo.fetch_daily([(38.1, 140.5, 1350)])

    assert len(calls) == 3
    assert days[0][0]["date"] == "2027-01-01"
    assert days[0][0]["snowfall_cm"] == 1


def test_fetch_daily_gives_up_after_the_last_attempt(monkeypatch):
    calls = answer_with(monkeypatch, [requests.ReadTimeout("slow")] * open_meteo.ATTEMPTS)

    with pytest.raises(requests.ReadTimeout):
        open_meteo.fetch_daily([(38.1, 140.5, 1350)])

    assert len(calls) == open_meteo.ATTEMPTS


def test_fetch_daily_does_not_retry_a_bad_request(monkeypatch):
    calls = answer_with(monkeypatch, [FakeResponse(400)])

    with pytest.raises(requests.HTTPError):
        open_meteo.fetch_daily([(38.1, 140.5, 1350)])

    assert len(calls) == 1
