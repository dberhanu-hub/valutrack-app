import { esc, getJson, money, percent, when } from "./format.js";

const MIN = -0.2;
const MAX = 0.6;
const place = (n) => ((Math.min(MAX, Math.max(MIN, n)) - MIN) / (MAX - MIN)) * 100;

function row(stock) {
  const { implied_growth: implied, past_growth: past } = stock;
  const faster = past !== null && implied > past;
  const left = Math.min(place(0), place(implied));
  const width = Math.abs(place(implied) - place(0));
  const tone = past === null ? "#8a8a8a" : faster ? "var(--red)" : "var(--green)";
  return `<li><a href="#/stock/${esc(stock.ticker)}">
    <span class="company"><b>${esc(stock.ticker)}</b><span>${esc(stock.name)}</span></span>
    <span class="track" aria-hidden="true"><i style="left:${left}%;width:${width}%;--fill:${tone}"></i><u style="left:${place(0)}%"></u>${past === null ? "" : `<em style="left:${place(past)}%"></em>`}</span>
    <span class="num ${past === null ? "" : faster ? "red" : "green"}">${percent(implied, 0)}</span>
    <span class="num grey">${percent(past, 0)}</span>
  </a></li>`;
}

/** One company worked through in plain words, using today's numbers. */
function example(stocks) {
  const usable = stocks.filter((s) => s.implied_growth > 0 && s.past_growth > 0);
  const stock = usable.find((s) => s.ticker === "AAPL") ?? usable[0];
  if (!stock) return "";
  const { implied_growth: needs, past_growth: past } = stock;
  const faster = needs > past;
  const scale = Math.max(needs, past);
  const bar = (label, growth, fill) => `<div>
      <dt>${label}</dt>
      <dd><i style="width:${(growth / scale) * 100}%;--fill:${fill}"></i><b>${percent(growth, 0)} a year</b></dd>
    </div>`;
  return `<section class="example">
    <div>
      <h2>Start with one: ${esc(stock.name)}</h2>
      <p>One share costs ${money(stock.price, stock.currency)}. For that to be a fair price, the cash the business makes would have to grow ${percent(needs, 0)} a year for five years. So far it has grown ${percent(past, 0)} a year.</p>
      <p><strong>${faster ? "The price is counting on faster growth than before, so it is red." : "The price needs less growth than before, so it is green."}</strong></p>
      <a href="#/stock/${esc(stock.ticker)}">Try your own numbers for ${esc(stock.ticker)}</a>
    </div>
    <dl>
      ${bar("Growth the price needs", needs, faster ? "var(--red)" : "var(--green)")}
      ${bar("Growth so far", past, "var(--white)")}
    </dl>
  </section>`;
}

export async function overviewPage(view, signal) {
  const { stocks, assumptions } = await getJson("api/overview", signal);
  const valued = stocks.filter((s) => s.implied_growth !== null).sort((a, b) => b.implied_growth - a.implied_growth);
  const others = stocks.filter((s) => s.implied_growth === null);
  const compared = valued.filter((s) => s.past_growth !== null);
  const faster = compared.filter((s) => s.implied_growth > s.past_growth).length;
  const oldest = stocks.map((s) => s.price_time).filter(Boolean).sort()[0];

  view.innerHTML = `<div class="wrap">
    <div class="hero">
      <h1>What growth is the price betting on?</h1>
      <p>A stock price is a bet on the future. ValuTrack works out how fast a company would have to grow to be worth its price today, then compares that with how fast it has grown so far.
      <strong>${faster} of these ${compared.length} companies need to grow faster than they have so far.</strong></p>
    </div>
    ${example(compared)}
    <h2>All companies, biggest bet first</h2>
    <div class="key">
      <span style="--swatch:var(--red)">Needs faster growth than before</span>
      <span style="--swatch:var(--green)">Needs slower growth than before</span>
      <span class="tick" style="--swatch:var(--white)">Growth so far</span>
      ${compared.length < valued.length ? `<span style="--swatch:#8a8a8a">Past growth can't be measured fairly</span>` : ""}
    </div>
    <ul class="bets">
      <li class="head"><span>Company</span><span>Cash flow growth a year, from ${percent(MIN, 0)} to ${percent(MAX, 0)} or more</span><span class="num">Growth the price needs</span><span class="num">Growth so far</span></li>
      ${valued.map(row).join("")}
    </ul>
    <p class="note"><strong>Red does not mean sell, and green does not mean buy.</strong> Red means the price expects a lot. A company can still deliver it.</p>
    <p class="note">Assumes you want a ${percent(assumptions.discount, 0)} yearly return and ${percent(assumptions.terminal)} growth after year five. Open a company to change both.
    A year of heavy investment lowers cash flow, which makes the growth it needs look higher. Prices are from ${when(oldest)} or later.</p>
    ${others.length ? `<p class="note">Not valued this way: ${others.map((s) => `<a href="#/stock/${esc(s.ticker)}">${esc(s.ticker)}</a>`).join(", ")}. Open one to see why.</p>` : ""}
  </div>`;
}
