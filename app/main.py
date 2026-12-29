"""ValuTrack web app: a small JSON API plus the static site."""

import os
import re
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles

from app.market import Market, NotFound, Unavailable
from app.valuation import DEFAULTS, overview_row, value_stock

ROOT = Path(__file__).resolve().parent.parent
TICKER = re.compile(r"[A-Z][A-Z0-9]{0,5}([.-][A-Z]{1,2})?")
REFRESH_HOURS = 6

market = Market(ROOT / "data" / "snapshot.json")


def keep_fresh():
    while True:
        market.refresh_universe()
        time.sleep(REFRESH_HOURS * 3600)


@asynccontextmanager
async def lifespan(_app):
    if os.environ.get("VALUTRACK_REFRESH", "1") == "1":
        threading.Thread(target=keep_fresh, daemon=True).start()
    yield


app = FastAPI(title="ValuTrack API", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1000)


@app.middleware("http")
async def headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if not request.url.path.startswith(("/docs", "/openapi")):  # the API docs load a CDN script
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'self'"
        )
        response.headers["Cache-Control"] = "no-cache"
    return response


def load(ticker):
    ticker = ticker.strip().upper()
    if not TICKER.fullmatch(ticker):
        raise HTTPException(400, "Enter a valid ticker, such as AAPL.")
    try:
        return market.get(ticker)
    except NotFound as exc:
        raise HTTPException(404, str(exc)) from exc
    except Unavailable as exc:
        raise HTTPException(503, str(exc)) from exc


@app.get("/healthz")
def health():
    return {"status": "ok"}


@app.get("/api/overview")
def overview():
    return {"assumptions": DEFAULTS, "stocks": [overview_row(s) for s in market.overview()]}


@app.get("/api/companies")
def companies():
    return market.companies()


@app.get("/api/stocks/{ticker}")
def stock(ticker: str):
    data, live = load(ticker)
    return {**data, "live": live}


@app.get("/api/stocks/{ticker}/valuation")
def valuation(
    ticker: str,
    growth: Annotated[float, Query(ge=-0.2, le=0.6)] = DEFAULTS["growth"],
    discount: Annotated[float, Query(ge=0.05, le=0.2)] = DEFAULTS["discount"],
    terminal: Annotated[float, Query(ge=0, le=0.04)] = DEFAULTS["terminal"],
):
    return value_stock(load(ticker)[0], growth, discount, terminal)


app.mount("/", StaticFiles(directory=ROOT / "static", html=True), name="site")
