"""Offline checks of the numbers ValuTrack shows."""

import math

import pandas as pd
import pytest

from app import valuation
from app.market import NotFound, build_stock, recent_free_cash_flow

INFO = {
    "longName": "Example Co", "currentPrice": 50.0, "marketCap": 5000.0,
    "sharesOutstanding": 40, "currency": "USD", "financialCurrency": "USD",
    "industry": "Software", "trailingEps": 2.0, "bookValue": 10.0,
    "totalCash": 50.0, "totalDebt": 200.0, "trailingPE": float("nan"),
}


def statement(values):
    return pd.DataFrame({"Free Cash Flow": list(values.values())}, index=pd.DatetimeIndex(values))


def stock(cash_flow=100.0, **changes):
    annual = None if cash_flow is None else statement({"2025-12-31": cash_flow})
    return build_stock("EX", INFO | changes, annual=annual)


def test_dcf_matches_hand_formula():
    result = valuation.value_stock(stock(), 0.08, 0.10, 0.025)
    flows = [100 * 1.08**n for n in range(1, 6)]
    present = sum(flow / 1.1**n for n, flow in enumerate(flows, 1))
    terminal = flows[-1] * 1.025 / (0.10 - 0.025) / 1.1**5
    expected = (present + terminal + 50 - 200) / 100
    assert result["value_per_share"] == pytest.approx(expected)
    assert result["difference"] == pytest.approx(expected / 50 - 1)
    assert result["sensitivity"]["values"][2][2] == pytest.approx(expected)


def test_implied_growth_reproduces_the_market_price():
    growth = valuation.implied_growth(stock(), 0.10, 0.025)
    assert valuation.value_stock(stock(), growth, 0.10, 0.025)["value_per_share"] == pytest.approx(50)


def test_implied_growth_is_none_when_out_of_range():
    assert valuation.implied_growth(stock(cash_flow=0.001), 0.10, 0.025) is None


def test_past_growth():
    assert valuation.past_growth([[2022, 100], [2023, 90], [2024, 121]]) == pytest.approx(0.10)
    assert valuation.past_growth([[2022, -5], [2023, 90], [2024, 121]]) is None
    assert valuation.past_growth([[2024, 121]]) is None


def test_share_count_covers_all_classes():
    assert stock()["shares"] == 100  # 5000 / 50, not the single-class 40


def test_missing_numbers_become_none():
    assert stock()["pe"] is None


def test_graham_number():
    assert stock()["graham_number"] == pytest.approx(math.sqrt(450))
    assert stock(trailingEps=-1.0)["graham_number"] is None
    assert stock(bookValue=536413.0)["graham_number"] is None  # wrong share class


def test_cash_flow_uses_four_consecutive_quarters_else_last_year():
    annual = statement({"2024-12-31": 70.0, "2025-12-31": 80.0})
    full = statement({"2025-09-30": 99.0, "2025-12-31": 1.0, "2026-03-31": 2.0, "2026-06-30": 3.0, "2026-09-30": 4.0})
    assert recent_free_cash_flow(full, annual) == (10.0, "12 months to Sep 2026")
    gap = statement({"2025-09-30": 1.0, "2026-03-31": 2.0, "2026-06-30": 3.0, "2026-09-30": 4.0})
    assert recent_free_cash_flow(gap, annual) == (80.0, "year to Dec 2025")
    assert recent_free_cash_flow(None, None) == (None, None)


@pytest.mark.parametrize("changes", [
    {"cash_flow": -5.0}, {"cash_flow": None}, {"totalDebt": None},
    {"financialCurrency": "TWD"}, {"industry": "Banks - Diversified"},
])
def test_dcf_declines_when_it_would_mislead(changes):
    result = valuation.value_stock(stock(**changes), 0.08, 0.10, 0.025)
    assert result["available"] is False and result["reason"]
    assert valuation.overview_row(stock(**changes))["implied_growth"] is None


def test_unknown_ticker():
    with pytest.raises(NotFound):
        build_stock("NOPE", {})
