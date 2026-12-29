"""Market data: fetch from Yahoo, cache it, and fall back to a saved snapshot."""

import json
import logging
import math
import threading
import time
from collections import OrderedDict, deque
from datetime import UTC, datetime

import pandas as pd
from finance.indicators import rsi

from app.valuation import graham_number, past_growth

log = logging.getLogger("valutrack")

# Companies on the overview, chosen to cover a range of sectors and sizes.
UNIVERSE = (
    "AAPL MSFT NVDA GOOGL AMZN META TSLA ADBE CRM V COST HD "
    "WMT KO PEP PG MCD JNJ LLY MRK XOM CVX CAT JPM"
).split()


class NotFound(Exception):
    pass


class Unavailable(Exception):
    pass


def number(value):
    """Return a finite float, or None when the provider has no usable value."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value) if math.isfinite(value) else None


def recent_free_cash_flow(quarterly, annual):
    """Return (amount, period) from reported statements: last four quarters, else last year.

    Yahoo's ready-made freeCashflow field can be far from the statements, so it isn't used.
    """
    column = "Free Cash Flow"
    if quarterly is not None and column in quarterly:
        last = quarterly[column].iloc[-4:]
        # Four quarter-ends in a row span about 273 days; a gap makes it longer.
        if len(last) == 4 and last.notna().all() and (last.index[-1] - last.index[0]).days < 300:
            return float(last.sum()), f"12 months to {last.index[-1]:%b %Y}"
    if annual is not None and column in annual:
        last = annual[column].dropna()
        if len(last):
            return float(last.iloc[-1]), f"year to {last.index[-1]:%b %Y}"
    return None, None


def cash_flow_history(annual):
    """Annual free cash flow as [[fiscal year, amount], ...], oldest first."""
    if annual is None or "Free Cash Flow" not in annual:
        return []
    values = annual["Free Cash Flow"].dropna()
    return [[int(date.year), float(value)] for date, value in values.items()]


def build_stock(ticker, info, closes=None, quarterly=None, annual=None):
    """Turn raw provider records into the fields the site uses."""
    price = number(info.get("currentPrice")) or number(info.get("regularMarketPrice"))
    if not price:
        raise NotFound(f"No stock found for {ticker}.")
    market_cap = number(info.get("marketCap"))
    quoted = number(info.get("regularMarketTime"))
    amount, period = recent_free_cash_flow(quarterly, annual)
    history = cash_flow_history(annual)
    has_prices = closes is not None and len(closes) > 0
    stock = {
        "ticker": ticker,
        "name": info.get("longName") or info.get("shortName") or ticker,
        "sector": info.get("sector"),
        "industry": info.get("industry"),
        "price": price,
        "currency": info.get("currency"),
        "financial_currency": info.get("financialCurrency"),
        "price_time": datetime.fromtimestamp(quoted, UTC).isoformat() if quoted else None,
        "market_cap": market_cap,
        # Yahoo's sharesOutstanding can cover one share class only (e.g. GOOGL),
        # while marketCap covers the company, so derive the count from marketCap.
        "shares": market_cap / price if market_cap else None,
        "pe": number(info.get("trailingPE")),
        "eps": number(info.get("trailingEps")),
        "book_value": number(info.get("bookValue")),
        "revenue_growth": number(info.get("revenueGrowth")),
        "gross_margin": number(info.get("grossMargins")),
        "free_cash_flow": amount,
        "cash_flow_period": period,
        "cash_flow_history": history,
        "past_growth": past_growth(history),
        "cash": number(info.get("totalCash")),
        "debt": number(info.get("totalDebt")),
        "rsi": number(float(rsi(closes).iloc[-1])) if has_prices else None,
        "prices": [[f"{date:%Y-%m-%d}", round(float(close), 2)] for date, close in closes.items()]
        if has_prices
        else [],
    }
    stock["graham_number"] = graham_number(stock)
    return stock


def company_record(company, ticker):
    """Yahoo's record for a company, keeping "no such ticker" apart from "request refused"."""
    from yfinance.config import YfConfig

    # By default yfinance logs these errors and returns an empty record for both cases.
    YfConfig.debug.hide_exceptions = False
    try:
        return company.get_info() or {}
    except Exception as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        if status == 404:
            raise NotFound(f"No stock found for {ticker}.") from exc
        raise Unavailable(f"Yahoo refused or failed the request ({status or type(exc).__name__}).") from exc


def fetch_stock(ticker):
    import yfinance

    # One Ticker object shares its session and company record across all four lookups.
    company = yfinance.Ticker(ticker.replace(".", "-"))  # Yahoo writes BRK.B as BRK-B
    info = company_record(company, ticker)
    if not info.get("currentPrice") and not info.get("regularMarketPrice"):
        raise NotFound(f"No stock found for {ticker}.")
    if info.get("quoteType") != "EQUITY":
        raise NotFound(f"{ticker} isn't a company stock, so there's no business to value.")
    if not info.get("financialCurrency"):
        # When Yahoo rejects part of a request, the record arrives without its financials.
        raise Unavailable(f"Yahoo returned an incomplete record for {ticker}.")

    def optional(label, load):
        """The site still works, with less detail, when one of these is missing."""
        try:
            result = load()
            return None if result.empty else result
        except Exception as exc:
            log.warning("%s unavailable for %s: %s", label, ticker, exc)
            return None

    def by_date(statement):
        return statement.T.apply(pd.to_numeric, errors="coerce").sort_index()

    closes = optional("prices", lambda: company.history(period="1y")["Close"].dropna())
    quarterly = optional("quarters", lambda: by_date(company.quarterly_cashflow))
    annual = optional("years", lambda: by_date(company.cashflow))
    if closes is None and quarterly is None and annual is None:
        raise Unavailable(f"Yahoo returned an incomplete record for {ticker}.")
    return build_stock(ticker, info, closes, quarterly, annual)


class Market:
    """Serves live data when it can, and the newest saved copy when it can't."""

    FRESH_SECONDS = 15 * 60
    RETRY_SECONDS = 60
    MAX_CACHED = 300
    MAX_FETCHES_PER_MINUTE = 40
    MAX_REFUSALS = 3
    PAUSE_SECONDS = 30 * 60

    def __init__(self, snapshot_path, fetch=fetch_stock, clock=time.monotonic):
        self._fetch, self._clock = fetch, clock
        self._snapshot = {}
        if snapshot_path.exists():
            self._snapshot = json.loads(snapshot_path.read_text(encoding="utf-8"))
        self._live = OrderedDict()
        self._failed = {}
        self._recent = deque()
        self._refusals, self._paused_until = 0, -math.inf
        self._lock = threading.Lock()
        # Yahoo rejects parallel sessions, so live lookups go one at a time.
        self._fetching = threading.Lock()

    def _fresh(self, ticker):
        with self._lock:
            saved = self._live.get(ticker)
        if saved and self._clock() - saved[0] < self.FRESH_SECONDS:
            return saved[1]
        return None

    def saved(self, ticker):
        """Newest copy held, without contacting the provider."""
        with self._lock:
            live = self._live.get(ticker)
        return live[1] if live else self._snapshot.get(ticker)

    def _may_fetch(self, ticker):
        now = self._clock()
        with self._lock:
            if now < self._paused_until:
                return False
            if now - self._failed.get(ticker, -math.inf) < self.RETRY_SECONDS:
                return False
            while self._recent and now - self._recent[0] > 60:
                self._recent.popleft()
            if len(self._recent) >= self.MAX_FETCHES_PER_MINUTE:
                return False
            self._recent.append(now)
            return True

    def _count_refusal(self, refused):
        """After several refusals in a row, stop asking for a while and use saved copies."""
        with self._lock:
            self._refusals = self._refusals + 1 if refused else 0
            if self._refusals >= self.MAX_REFUSALS:
                self._refusals = 0
                self._paused_until = self._clock() + self.PAUSE_SECONDS
                log.warning("Live data paused for %d minutes, using saved copies", self.PAUSE_SECONDS // 60)

    def get(self, ticker):
        """Return (stock, is_live)."""
        stock = self._fresh(ticker)
        if stock:
            return stock, True
        with self._fetching:
            stock = self._fresh(ticker)  # another visitor may have just loaded it
            if stock:
                return stock, True
            missing = None
            if self._may_fetch(ticker):
                try:
                    stock = self._fetch(ticker)
                except Exception as exc:
                    log.warning("Live lookup failed for %s: %s", ticker, exc)
                    missing = exc if isinstance(exc, NotFound) else None
                    self._count_refusal(refused=missing is None)
                    with self._lock:
                        if len(self._failed) > 1000:
                            self._failed.clear()
                        self._failed[ticker] = self._clock()
                else:
                    self._count_refusal(refused=False)
                    with self._lock:
                        self._live[ticker] = (self._clock(), stock)
                        self._live.move_to_end(ticker)
                        while len(self._live) > self.MAX_CACHED:
                            self._live.popitem(last=False)
                    return stock, True
        # A blocked provider can look like "not found", so prefer a saved copy to an error.
        stock = self.saved(ticker)
        if stock:
            return stock, False
        if missing:
            raise missing
        raise Unavailable(
            f"Live data is unavailable right now, and there is no saved copy of {ticker}. "
            "Try a company from the overview, or come back later."
        )

    def companies(self):
        """Every company that loads without the provider, for the search box."""
        with self._lock:
            known = {**self._snapshot, **{ticker: entry[1] for ticker, entry in self._live.items()}}
        return [{"ticker": ticker, "name": known[ticker]["name"]} for ticker in sorted(known)]

    def overview(self):
        return [stock for stock in map(self.saved, UNIVERSE) if stock]

    def refresh_universe(self, pause=1.5):
        for ticker in UNIVERSE:
            try:
                self.get(ticker)
            except (NotFound, Unavailable) as exc:
                log.warning("%s", exc)
            time.sleep(pause)
