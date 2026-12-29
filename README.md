# ValuTrack

**What growth is a stock's price betting on?**

ValuTrack runs a discounted cash flow (DCF) model backwards. Instead of asking for a growth guess and returning a value, it starts from today's price, finds the yearly cash flow growth that price needs, and compares it with what the company has delivered.

**Live site: https://valutrack.onrender.com** (free hosting, so the first visit can take up to a minute)

[![ValuTrack overview: the growth each stock price needs next to its past growth](docs/overview.jpg)](https://valutrack.onrender.com)

## What it does

- **Overview:** 24 large companies ranked by the growth their prices need, next to their past growth.
- **Company pages:** search by name or ticker to see its needed growth, an adjustable DCF, a sensitivity table, a price chart and cash flow history.
- **Learn and Method:** plain-language definitions, assumptions and known limits.

## How it works

```
Browser (HTML, CSS, JavaScript modules, SVG charts)
   │  JSON
FastAPI ── app/main.py        routes, input checks, security headers
   ├────── app/valuation.py   DCF, reverse DCF, sensitivity, Graham Number
   └────── app/market.py      Yahoo Finance data, cache, limits, fallback
              ├── data/snapshot.json   saved copies used when live data fails
              └── data/tickers.txt     which companies to save
```

The reverse DCF uses bisection. Value per share always rises with growth, so there is one growth rate at which it equals the market price.

## Problems found and handled

| Problem | Fix |
|---|---|
| Yahoo's ready-made free cash flow was far from reported statements (Microsoft: $3.0B against $60.0B, December 2026) | Add up the last four reported quarters |
| Share counts can cover one share class, as with Alphabet | Divide market value by price |
| Yahoo rejects parallel sessions and may return partial records | Fetch one company at a time and reject incomplete records |
| The data source can fail or block a server, as it did on the first public deploy | Serve saved copies of nearly all of the S&P 500 and other popular stocks, labeled with their date, and pause live lookups after repeated refusals |
| A blocked request looked the same as an unknown ticker | Read the provider's error code, so real companies are never reported as missing |
| A cash flow DCF misleads for banks, insurers and mixed currencies | Decline to value them and explain why |

## Run it

Needs Python 3.12 or newer.

```
python -m venv .venv
.venv\Scripts\activate          # macOS or Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload
```

Open http://localhost:8000. API docs are at http://localhost:8000/docs.

Run the tests, which need no network, with `python -m pytest`. Update the saved data with `python -m scripts.refresh_snapshot`.

## Deploy

`render.yaml` describes a web service for [Render](https://render.com). Create a Blueprint there from this repository.

## Limits

- Yahoo Finance data is unofficial and for personal or educational use. A commercial version needs a licensed data provider.
- Needed growth depends on the discount rate and on the starting year of cash flow. See the Method page.
- For learning, not financial advice.

## Credits

The core DCF and RSI functions come from the [Finance toolkit](https://github.com/shashankvemuri/Finance) by Shashank Vemuri (MIT license). Market data comes from Yahoo Finance through [yfinance](https://github.com/ranaroussi/yfinance).
