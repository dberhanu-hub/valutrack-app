import { esc, getJson, percent, when } from "./format.js";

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
      <p>Every stock price assumes a future. ValuTrack works backwards from the price to the yearly cash flow growth it needs for the next five years, then compares that with what the company has delivered.
      <strong>${faster} of these ${compared.length} companies need to grow faster than they have.</strong></p>
    </div>
    <div class="key">
      <span style="--swatch:var(--red)">Price needs faster growth than the past</span>
      <span style="--swatch:var(--green)">Price needs slower growth</span>
      <span class="tick" style="--swatch:var(--white)">Past growth</span>
    </div>
    <ul class="bets">
      <li class="head"><span>Company</span><span>Yearly growth, from ${percent(MIN, 0)} to ${percent(MAX, 0)} or more</span><span class="num">Needed</span><span class="num">Past</span></li>
      ${valued.map(row).join("")}
    </ul>
    <p class="note">Assumes you want a ${percent(assumptions.discount, 0)} yearly return and ${percent(assumptions.terminal)} growth after year five. Open a company to change both.
    A year of heavy investment lowers cash flow, which makes the needed growth look higher. Prices are from ${when(oldest)} or later.</p>
    ${others.length ? `<p class="note">Not valued this way: ${others.map((s) => `<a href="#/stock/${esc(s.ticker)}">${esc(s.ticker)}</a>`).join(", ")}. Open one to see why.</p>` : ""}
  </div>`;
}
