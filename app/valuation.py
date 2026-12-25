"""Valuation math. Pure functions: no network, no web framework."""

import math

from finance.analytics import discounted_cash_flow

FORECAST_YEARS = 5
DEFAULTS = {"growth": 0.08, "discount": 0.10, "terminal": 0.025}
GROWTH_LIMITS = (-0.5, 1.5)


def graham_number(stock):
    """sqrt(22.5 x EPS x book value per share); needs both to be positive."""
    eps, book = stock["eps"], stock["book_value"]
    if stock["currency"] != stock["financial_currency"]:
        return None
    if not eps or not book or eps <= 0 or book <= 0:
        return None
    # Yahoo can report book value for another share class (BRK.B gets the BRK.A figure).
    if book > 20 * stock["price"]:
        return None
    return math.sqrt(22.5 * eps * book)


def past_growth(history):
    """Compound yearly growth between the first and last annual cash flow, or None."""
    if len(history) < 3:
        return None
    (first_year, first), (last_year, last) = history[0], history[-1]
    if first <= 0 or last <= 0 or last_year <= first_year:
        return None
    return (last / first) ** (1 / (last_year - first_year)) - 1


def dcf_problem(stock):
    """Explain why a simple DCF would mislead for this stock, or return None."""
    if (stock["industry"] or "").startswith(("Banks", "Insurance")):
        return "Cash flow at banks and insurers includes customer money, so this DCF doesn't suit them."
    if stock["currency"] != stock["financial_currency"]:
        return (
            f"The stock trades in {stock['currency']} but reports in "
            f"{stock['financial_currency']}, so the figures can't be compared directly."
        )
    if stock["free_cash_flow"] is None:
        return "No free cash flow figure is available for this company."
    if stock["free_cash_flow"] <= 0:
        return "Free cash flow is negative, so this simple DCF can't value the company."
    if stock["cash"] is None or stock["debt"] is None or stock["shares"] is None:
        return "The cash, debt or share count this DCF needs is missing."
    return None


def run_dcf(stock, growth, discount, terminal):
    flows = [stock["free_cash_flow"] * (1 + growth) ** n for n in range(1, FORECAST_YEARS + 1)]
    result = discounted_cash_flow(
        flows, discount, terminal, cash=stock["cash"], debt=stock["debt"], shares=stock["shares"]
    )
    return flows, result


def implied_growth(stock, discount, terminal):
    """Reverse DCF: the five-year growth rate at which the DCF equals today's price.

    Value rises with growth, so bisection finds the single answer. Returns None when
    the answer lies outside GROWTH_LIMITS.
    """

    def gap(growth):
        return run_dcf(stock, growth, discount, terminal)[1].value_per_share - stock["price"]

    low, high = GROWTH_LIMITS
    if gap(low) > 0 or gap(high) < 0:
        return None
    for _ in range(40):
        middle = (low + high) / 2
        if gap(middle) < 0:
            low = middle
        else:
            high = middle
    return (low + high) / 2


def sensitivity(stock, growth, discount, terminal):
    """Value per share for nearby growth and discount rates."""
    growths = [growth + step for step in (-0.06, -0.03, 0, 0.03, 0.06)]
    discounts = [discount + step for step in (-0.02, -0.01, 0, 0.01, 0.02)]
    return {
        "growths": growths,
        "discounts": discounts,
        "values": [
            [
                run_dcf(stock, g, d, terminal)[1].value_per_share if d >= terminal + 0.01 else None
                for d in discounts
            ]
            for g in growths
        ],
    }


def value_stock(stock, growth, discount, terminal):
    problem = dcf_problem(stock)
    if problem:
        return {"available": False, "reason": problem}
    flows, result = run_dcf(stock, growth, discount, terminal)
    return {
        "available": True,
        "value_per_share": result.value_per_share,
        "difference": result.value_per_share / stock["price"] - 1,
        "terminal_share": result.terminal_present_value / result.enterprise_value,
        "cash_flows": flows,
        "present_values": [float(value) for value in result.present_values],
        "implied_growth": implied_growth(stock, discount, terminal),
        "sensitivity": sensitivity(stock, growth, discount, terminal),
    }


def overview_row(stock):
    """One line of the overview, valued with the default discount and terminal rates."""
    problem = dcf_problem(stock)
    fields = ("ticker", "name", "sector", "price", "currency", "market_cap", "pe", "price_time")
    return {
        **{field: stock[field] for field in fields},
        "past_growth": stock["past_growth"],
        "implied_growth": None
        if problem
        else implied_growth(stock, DEFAULTS["discount"], DEFAULTS["terminal"]),
        "reason": problem,
    }
