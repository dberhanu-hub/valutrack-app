"""API, cache and fallback behavior, with the data provider replaced by a fake."""

import json

import pytest
from fastapi.testclient import TestClient

from app import main
from app.market import Market, NotFound, Unavailable, build_stock, company_record

INFO = {
    "currentPrice": 50.0, "marketCap": 5000.0, "currency": "USD", "financialCurrency": "USD",
    "totalCash": 50.0, "totalDebt": 200.0,
}


class Provider:
    def __init__(self):
        self.calls, self.error = 0, None

    def __call__(self, ticker):
        self.calls += 1
        if self.error:
            raise self.error
        return build_stock(ticker, INFO)


@pytest.fixture
def setup(tmp_path):
    path = tmp_path / "snapshot.json"
    path.write_text(json.dumps({"AAPL": build_stock("AAPL", INFO)}))
    provider, now = Provider(), [0.0]
    return Market(path, fetch=provider, clock=lambda: now[0]), provider, now


def test_repeat_lookups_use_the_cache_until_it_expires(setup):
    market, provider, now = setup
    market.get("KO")
    market.get("KO")
    assert provider.calls == 1
    now[0] = Market.FRESH_SECONDS + 1
    market.get("KO")
    assert provider.calls == 2


def test_provider_failure_falls_back_to_snapshot_and_waits_before_retrying(setup):
    market, provider, now = setup
    provider.error = RuntimeError("blocked")
    assert market.get("AAPL")[1] is False
    assert market.get("AAPL")[1] is False
    assert provider.calls == 1
    provider.error, now[0] = None, Market.RETRY_SECONDS + 1
    assert market.get("AAPL")[1] is True


def test_failure_without_a_saved_copy_is_an_error(setup):
    market, provider, _ = setup
    provider.error = RuntimeError("blocked")
    with pytest.raises(Unavailable):
        market.get("KO")
    provider.error = NotFound("No stock found")
    with pytest.raises(NotFound):
        market.get("ZZZZ")


@pytest.mark.parametrize(("status", "expected"), [(404, NotFound), (401, Unavailable), (429, Unavailable)])
def test_a_refused_request_is_not_reported_as_an_unknown_ticker(status, expected):
    class Refused(Exception):
        response = type("Response", (), {"status_code": status})

    class Company:
        def get_info(self):
            raise Refused

    with pytest.raises(expected):
        company_record(Company(), "DIS")


def test_repeated_refusals_pause_live_lookups(setup):
    market, provider, now = setup
    provider.error = RuntimeError("blocked")
    for ticker in ("A", "B", "C", "D"):
        with pytest.raises(Unavailable):
            market.get(ticker)
    assert provider.calls == Market.MAX_REFUSALS
    assert market.get("AAPL")[1] is False  # saved copies still work during the pause
    provider.error, now[0] = None, Market.PAUSE_SECONDS + 1
    assert market.get("D")[1] is True


def test_live_lookups_are_limited_per_minute(setup):
    market, provider, _ = setup
    for number in range(Market.MAX_FETCHES_PER_MINUTE):
        market.get(f"T{number}")
    with pytest.raises(Unavailable):
        market.get("ONEMORE")
    assert provider.calls == Market.MAX_FETCHES_PER_MINUTE


@pytest.fixture
def client(setup, monkeypatch):
    monkeypatch.setenv("VALUTRACK_REFRESH", "0")
    monkeypatch.setattr(main, "market", setup[0])
    return TestClient(main.app), setup[1]


def test_routes(client):
    web, provider = client
    assert web.get("/healthz").json() == {"status": "ok"}
    assert "ValuTrack" in web.get("/").text
    assert [s["ticker"] for s in web.get("/api/overview").json()["stocks"]] == ["AAPL"]
    assert web.get("/api/companies").json() == [{"ticker": "AAPL", "name": "AAPL"}]
    assert web.get("/api/stocks/ko").json()["live"] is True
    assert web.get("/api/stocks/KO/valuation").json()["available"] is False  # no cash flow
    assert web.get("/api/stocks/bad!!").status_code == 400
    assert web.get("/api/stocks/KO/valuation?discount=0.9").status_code == 422
    provider.error = NotFound("No stock found for ZZZZ.")
    assert web.get("/api/stocks/ZZZZ").status_code == 404
