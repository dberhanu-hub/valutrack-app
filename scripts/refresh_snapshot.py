"""Save current data for well-known companies, used when live data is unavailable.

Run from the project folder: python -m scripts.refresh_snapshot [TICKER ...]
"""

import json
import sys
import time
from pathlib import Path

from app.market import ALSO_SAVED, UNIVERSE, fetch_stock

TARGET = Path(__file__).resolve().parent.parent / "data" / "snapshot.json"


def attempt(ticker):
    for wait in (2, 0):
        try:
            return fetch_stock(ticker)
        except Exception as exc:
            print(f"{ticker}: {exc}")
            time.sleep(wait)
    return None


def main():
    saved = json.loads(TARGET.read_text(encoding="utf-8")) if TARGET.exists() else {}
    for ticker in sys.argv[1:] or UNIVERSE + ALSO_SAVED:
        stock = attempt(ticker)
        if stock:
            saved[ticker] = stock
        else:
            print(f"{ticker}: kept the previous copy")
    TARGET.parent.mkdir(exist_ok=True)
    TARGET.write_text(json.dumps(saved, separators=(",", ":"), allow_nan=False), encoding="utf-8")
    print(f"Saved {len(saved)} companies to {TARGET.name}")


if __name__ == "__main__":
    main()
