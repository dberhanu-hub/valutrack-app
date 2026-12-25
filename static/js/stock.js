import { cashChart, priceChart } from "./charts.js";
import { bigMoney, esc, getJson, money, percent, plain, when } from "./format.js";

const SLIDERS = [
  { id: "growth", label: "Cash flow growth, next 5 years", min: -10, max: 40, step: 0.5, start: 8 },
  { id: "discount", label: "Return you want each year (discount rate)", min: 6, max: 18, step: 0.5, start: 10 },
  { id: "terminal", label: "Growth after year 5", min: 0, max: 4, step: 0.1, start: 2.5 },
];

const rsiNote = (n) => (n === null ? "" : n > 70 ? " (overbought)" : n < 30 ? " (oversold)" : " (neutral)");

function verdict(stock, result) {
  if (!result.available) {
    return ["plain", "This company needs a different method.", result.reason];
  }
  const implied = result.implied_growth;
  const past = stock.past_growth;
  if (implied === null) {
    return ["plain", "No reasonable growth rate explains this price.", "The growth needed is outside the −50% to 150% range this tool searches."];
  }
  const headline =
    implied < 0
      ? `At this price, cash flow could shrink ${percent(-implied, 0)} a year.`
      : `This price needs cash flow to grow ${percent(implied, 0)} a year.`;
  const years = stock.cash_flow_history;
  if (past === null) {
    return ["plain", headline, "There isn't a clean run of positive cash flow to compare that with."];
  }
  return [
    implied > past ? "hot" : "",
    headline,
    `That is for five years in a row. From ${years[0][0]} to ${years.at(-1)[0]}, it ${past < 0 ? "shrank" : "grew"} ${percent(Math.abs(past), 0)} a year.`,
  ];
}

function sensitivityTable({ growths, discounts, values }, price, currency) {
  const shade = (value) => {
    if (value === null) return "transparent";
    const strength = Math.min(1, Math.abs(value / price - 1));
    return value >= price ? `rgb(57 255 20 / ${0.12 + strength * 0.3})` : `rgb(255 69 69 / ${0.12 + strength * 0.4})`;
  };
  return `<div class="scroll"><table class="grid">
    <caption class="hidden">Value per share for different growth and discount rates</caption>
    <tr><th scope="col">Growth</th>${discounts.map((d) => `<th scope="col">${percent(d)}</th>`).join("")}</tr>
    ${values
      .map(
        (row, i) => `<tr><th scope="row">${percent(growths[i])}</th>${row
          .map((value, j) => `<td class="${i === 2 && j === 2 ? "now" : ""}" style="--cell:${shade(value)}">${value === null ? "–" : money(Math.round(value), currency).replace(/\.00$/, "")}</td>`)
          .join("")}</tr>`,
      )
      .join("")}
  </table></div>`;
}

export async function stockPage(view, signal, ticker) {
  const stock = await getJson(`api/stocks/${encodeURIComponent(ticker)}`, signal);
  const { currency, financial_currency: reported } = stock;
  const stats = [
    ["Market value", bigMoney(stock.market_cap, currency)],
    ["P/E ratio", plain(stock.pe)],
    ["Revenue growth", percent(stock.revenue_growth)],
    ["Gross margin", percent(stock.gross_margin)],
    ["RSI, 14 days", `${plain(stock.rsi, 0)}${rsiNote(stock.rsi)}`],
    ["Free cash flow", bigMoney(stock.free_cash_flow, reported)],
    ["Cash", bigMoney(stock.cash, reported)],
    ["Debt", bigMoney(stock.debt, reported)],
    ["Earnings per share", money(stock.eps, currency)],
    ["Graham Number", money(stock.graham_number, currency)],
  ];
  document.title = `${stock.ticker} · ValuTrack`;

  view.innerHTML = `<div class="wrap">
    <a class="back" href="#/">← All companies</a>
    <div class="title">
      <div><h1>${esc(stock.name)}</h1><p class="grey">${esc([stock.ticker, stock.sector, stock.industry].filter(Boolean).join(" · "))}</p></div>
      <div><div class="price">${money(stock.price, currency)}</div><p class="small grey">${stock.live ? "" : "Saved copy, live data is unavailable. "}Price from ${when(stock.price_time)}</p></div>
    </div>
    <div class="verdict plain" id="verdict" aria-live="polite"><p class="big">Working out what the price assumes…</p></div>
    <section class="panel" id="model" hidden>
      <div class="model">
        <div>
          <h2>Make your own estimate</h2>
          <p class="small grey">The starting rates are practice values, not forecasts.</p>
          <output class="value" id="value"></output>
          <p id="compare"></p>
          ${SLIDERS.map((s) => `<div class="slider"><div><label for="${s.id}">${s.label}</label><output id="${s.id}-out" for="${s.id}">${s.start.toFixed(1)}%</output></div>
            <input type="range" id="${s.id}" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.start}"></div>`).join("")}
        </div>
        <div>
          <h2>How much the answer moves</h2>
          <p class="small grey">Value per share. Discount rate across, growth down. Green is above today's price, red is below.</p>
          <div id="grid"></div>
          <p class="note" id="terminal-note"></p>
        </div>
      </div>
    </section>
    <dl class="stats">${stats.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join("")}</dl>
    <div class="two">
      ${stock.prices.length > 1 ? `<section class="panel"><h2>Price, past year</h2><p class="small grey" id="readout"></p><svg class="chart" id="prices" role="img" aria-label="Line chart of the share price over the past year"></svg></section>` : ""}
      ${stock.cash_flow_history.length ? `<section class="panel"><h2>Free cash flow by fiscal year</h2><p class="small grey">Cash left after running and investing in the business</p><svg class="chart" id="cash" role="img" aria-label="Bar chart of free cash flow: ${stock.cash_flow_history.map(([y, v]) => `${y} ${bigMoney(v, reported)}`).join(", ")}"></svg></section>` : ""}
    </div>
  </div>`;

  const find = (id) => view.querySelector(`#${id}`);
  if (find("prices")) priceChart(find("prices"), find("readout"), stock.prices, currency);
  if (find("cash")) cashChart(find("cash"), stock.cash_flow_history, reported);

  let pending = new AbortController();
  async function update() {
    pending.abort();
    pending = new AbortController();
    const rates = SLIDERS.map(({ id }) => {
      find(`${id}-out`).textContent = `${Number(find(id).value).toFixed(1)}%`;
      return `${id}=${find(id).value / 100}`;
    });
    let result;
    try {
      result = await getJson(`api/stocks/${encodeURIComponent(stock.ticker)}/valuation?${rates.join("&")}`, AbortSignal.any([signal, pending.signal]));
    } catch (error) {
      if (error.name === "AbortError") return;
      result = { available: false, reason: error.message };
    }
    const [tone, headline, detail] = verdict(stock, result);
    find("verdict").className = `verdict ${tone}`;
    find("verdict").innerHTML = `<p class="big">${headline}</p><p>${esc(detail)}</p>`;
    find("model").hidden = !result.available;
    if (!result.available) return;
    find("value").textContent = money(result.value_per_share, currency);
    const above = result.difference >= 0;
    find("compare").innerHTML = `per share, <strong class="${above ? "green" : "red"}">${percent(Math.abs(result.difference), 0)} ${above ? "above" : "below"}</strong> today's price`;
    find("grid").innerHTML = sensitivityTable(result.sensitivity, stock.price, currency);
    find("terminal-note").textContent = `${percent(result.terminal_share, 0)} of the company value comes from after year five, the hardest part to predict. The estimate starts from ${bigMoney(stock.free_cash_flow, reported)} of free cash flow (${stock.cash_flow_period}).`;
  }
  let timer;
  for (const { id } of SLIDERS) {
    find(id).addEventListener("input", () => {
      find(`${id}-out`).textContent = `${Number(find(id).value).toFixed(1)}%`;
      clearTimeout(timer);
      timer = setTimeout(update, 100);
    });
  }
  await update();
}
