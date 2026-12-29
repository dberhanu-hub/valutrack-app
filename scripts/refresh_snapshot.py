"""Save current data for well-known companies, used when live data is unavailable.

Run from the project folder: python -m scripts.refresh_snapshot [TICKER ...]
With no tickers it covers the overview companies and everything in data/tickers.txt.
"""

import json
import sys
import time
from pathlib import Path

from app.market import UNIVERSE, NotFound, fetch_stock

DATA = Path(__file__).resolve().parent.parent / "data"
TARGET = DATA / "snapshot.json"


def attempt(ticker):
    for wait in (3, 0):
        try:
            stock = fetch_stock(ticker)
            # A company that stopped trading still has a last price, but no quote time or history.
            if stock["price_time"] and len(stock["prices"]) > 20:
                return stock
            print(f"{ticker}: no current trading data")
        except NotFound as exc:
            print(f"{ticker}: {exc}")
            return None
        except Exception as exc:
            print(f"{ticker}: {exc}")
        time.sleep(wait)
    return None


def save(stocks):
    text = json.dumps(stocks, separators=(",", ":"), allow_nan=False)
    partial = TARGET.with_suffix(".tmp")
    partial.write_text(text, encoding="utf-8")
    partial.replace(TARGET)


def main():
    saved = json.loads(TARGET.read_text(encoding="utf-8")) if TARGET.exists() else {}
    wanted = sys.argv[1:] or UNIVERSE + (DATA / "tickers.txt").read_text(encoding="utf-8").split()
    failures = 0
    for count, ticker in enumerate(wanted, 1):
        stock = attempt(ticker)
        if stock:
            saved[ticker] = stock
            failures = 0
        else:
            failures += 1
            print(f"{ticker}: not updated")
        if failures == 8:
            print("Stopping: eight failures in a row, so Yahoo is probably refusing requests")
            break
        if count % 50 == 0:
            save(saved)
            print(f"{count} of {len(wanted)}")
    save(saved)
    print(f"Saved {len(saved)} companies to {TARGET.name}")


if __name__ == "__main__":
    main()
