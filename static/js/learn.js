import { esc } from "./format.js";

const TYPES = [
  ["Growth", "Sales rise much faster than the economy, and profit is put back into the business.", "Large gains if the growth lasts", "Falls hard when growth slows or rates rise", "Revenue growth, gross margin, PEG"],
  ["Value", "The price looks low next to earnings, cash flow or assets.", "A cushion if the estimate is a little wrong", "Some stocks are cheap for a good reason", "P/E, price to book, EV/EBITDA"],
  ["Dividend", "Pays shareholders cash on a regular schedule.", "Income that can be reinvested", "A very high yield can mean a cut is coming", "Yield, payout ratio, cash flow cover"],
  ["Cyclical", "Profit follows the economy, as with machinery, cars and metals.", "Strong gains in a recovery", "A low P/E can appear right at the peak", "Order backlog, inventories, debt"],
  ["Defensive", "Sells things people buy in any economy, such as food and medicine.", "Steadier earnings in a downturn", "Often lags when markets rise quickly", "Beta, earnings stability, debt"],
  ["Large, mid and small cap", "Groups by total market value. Common cut-offs are $10 billion and $2 billion.", "Smaller companies have more room to grow", "Smaller companies fail more often and trade less", "Market value, trading volume, cash runway"],
];

const TERMS = [
  ["Beta", "How much a stock tends to move with the market. A beta of 1 moves in line with it; 2 moves about twice as much."],
  ["Discount rate", "The yearly return you want for taking the risk. A higher rate makes future cash worth less today."],
  ["Discounted cash flow (DCF)", "Estimates value by projecting future cash and converting it into today's money."],
  ["Dividend yield", "Yearly dividend divided by share price. A $4 dividend on a $100 share is a 4% yield."],
  ["Earnings per share (EPS)", "Profit divided by the number of shares."],
  ["EV/EBITDA", "Company value including debt, divided by profit before interest, tax and depreciation. Useful for comparing companies with different debt."],
  ["Free cash flow", "Cash from operations minus spending on equipment and buildings."],
  ["Graham Number", "√(22.5 × EPS × book value per share). Benjamin Graham's rough price ceiling for cautious investors. It suits asset-heavy companies better than software ones."],
  ["Implied growth", "The growth rate that makes a DCF equal today's price. Also called a reverse DCF."],
  ["Intrinsic value", "What a company is worth based on its business rather than its share price. It is always an estimate."],
  ["Market value", "Share price times all shares. Also called market cap."],
  ["P/E ratio", "Share price divided by earnings per share. At a P/E of 20, you pay $20 for each $1 of yearly profit."],
  ["PEG ratio", "P/E divided by the earnings growth rate. It puts a high P/E in context, but relies on a growth forecast."],
  ["RSI", "A 0 to 100 score of recent price moves. Above 70 is called overbought and below 30 oversold, though neither reliably predicts what comes next."],
  ["Stop loss", "A price chosen in advance at which you would sell to limit a loss."],
  ["Terminal value", "The part of a DCF that covers every year after the forecast. It is often most of the total."],
];

export function learnPage(view) {
  view.innerHTML = `<div class="wrap prose">
    <h1>Read a stock like an analyst</h1>
    <section>
      <h2>Start with one question</h2>
      <p>Don't ask whether a stock is cheap. Ask what has to happen for its price to make sense, then decide whether you believe it. Try it with <a href="#/stock/KO">Coca-Cola</a>, then <a href="#/stock/NVDA">Nvidia</a>, and raise the discount rate by two points on each.</p>
    </section>
    <section>
      <h2>Common types of stock</h2>
      <p>A company can fit more than one.</p>
      <div class="cards">${TYPES.map(([name, what, good, risk, watch]) => `<article><h3>${name}</h3><p>${what}</p><dl><dt>Upside</dt><dd>${good}</dd><dt>Risk</dt><dd>${risk}</dd><dt>Watch</dt><dd>${watch}</dd></dl></article>`).join("")}</div>
    </section>
    <section>
      <h2>Terms</h2>
      <label class="hidden" for="filter">Search terms</label>
      <input id="filter" type="search" placeholder="Search terms, like cash flow">
      <dl class="terms" id="terms" aria-live="polite"></dl>
    </section>
  </div>`;
  const list = view.querySelector("#terms");
  const show = (query) => {
    const found = TERMS.filter((term) => term.join(" ").toLowerCase().includes(query.trim().toLowerCase()));
    list.innerHTML = found.length
      ? found.map(([name, meaning]) => `<div><dt>${name}</dt><dd>${meaning}</dd></div>`).join("")
      : `<div>No terms match “${esc(query)}”.</div>`;
  };
  view.querySelector("#filter").addEventListener("input", (event) => show(event.target.value));
  show("");
}

export function methodPage(view) {
  view.innerHTML = `<div class="wrap prose">
    <h1>How the numbers are made</h1>
    <section>
      <h2>From price to needed growth</h2>
      <p>A normal DCF takes a growth guess and returns a value. ValuTrack also runs it backwards: it searches for the growth rate that makes the value equal today's price. Value always rises with growth, so there is only one answer.</p>
      <p class="formula">value per share = (five years of cash flow + terminal value, in today's money + cash − debt) ÷ shares</p>
      <ul>
        <li>Starting cash flow is the last four reported quarters, or the last full year if a quarter is missing.</li>
        <li>Growth is the same in each of the five years, then drops to the long-run rate.</li>
        <li>Past growth is the compound yearly rate between the first and last fiscal years available, usually four.</li>
      </ul>
    </section>
    <section>
      <h2>Data problems this handles</h2>
      <ul>
        <li><strong>Cash flow that doesn't match the filings.</strong> Yahoo's ready-made figure was far from the reported quarters for several large companies, so ValuTrack adds up the statements itself.</li>
        <li><strong>Missing share classes.</strong> Share counts can cover one class only, as with Alphabet. ValuTrack divides total market value by price instead.</li>
        <li><strong>Mixed currencies.</strong> Some companies trade in dollars but report in another currency. Those are not valued.</li>
        <li><strong>Banks and insurers.</strong> Their cash flow includes customer money, so they are not valued this way.</li>
        <li><strong>Outages.</strong> If live data fails, a dated saved copy is shown and labeled.</li>
      </ul>
    </section>
    <section>
      <h2>What it can't tell you</h2>
      <ul>
        <li>One year of unusual investment or one-off payments can skew the starting cash flow and the past growth rate.</li>
        <li>Reported free cash flow is after interest and ignores the cost of paying staff in shares. The first makes estimates low for companies with a lot of debt; the second makes them high for companies that pay heavily in stock.</li>
        <li>A single discount rate can't reflect how risky each company is.</li>
        <li>Needing fast growth doesn't make a stock a bad investment, and needing slow growth doesn't make it a good one.</li>
      </ul>
    </section>
    <section>
      <h2>Built with</h2>
      <p>Python and FastAPI, plain JavaScript and SVG. The core DCF and RSI functions come from the open-source <a href="https://github.com/shashankvemuri/Finance">Finance toolkit</a> by Shashank Vemuri (MIT license). Data comes from Yahoo Finance through yfinance.</p>
    </section>
  </div>`;
}
