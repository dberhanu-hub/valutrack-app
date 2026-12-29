import { esc } from "./format.js";
import { learnPage, methodPage } from "./learn.js";
import { overviewPage } from "./overview.js";
import { companies, findTicker, suggestions } from "./search.js";
import { stockPage } from "./stock.js";

const view = document.querySelector("#view");
let current = new AbortController();
let first = true;

/** Shown instead of an error when there is no data for a search. */
async function notCovered(text, signal) {
  const [offered, all] = [await suggestions(text), await companies()];
  if (signal.aborted) return;
  document.title = "Not covered yet · ValuTrack";
  view.innerHTML = `<div class="wrap missing" role="status">
    <h1>ValuTrack doesn't cover “${esc(text.slice(0, 40))}” yet</h1>
    <p>It may be a smaller company, a fund or a different spelling.${all.length ? ` ${all.length} companies are ready to open, including nearly all of the S&amp;P 500.` : ""}</p>
    ${offered.length ? `<h2>Try one of these</h2><ul>${offered.map((c) => `<li><a href="#/stock/${esc(c.ticker)}"><b>${esc(c.ticker)}</b> ${esc(c.name)}</a></li>`).join("")}</ul>` : ""}
    <p><a href="#/">See the overview</a></p>
  </div>`;
}

async function route() {
  current.abort();
  current = new AbortController();
  const { signal } = current;
  const [page = "", argument = ""] = location.hash.replace(/^#\/?/, "").split("/");
  const name = { "": "overview", stock: "stock", learn: "learn", method: "method" }[page] ?? "overview";

  for (const link of document.querySelectorAll("nav a")) {
    if (link.dataset.page === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  document.title = { learn: "Learn · ValuTrack", method: "Method · ValuTrack" }[name] ?? "ValuTrack";
  view.innerHTML = `<p class="wrap loading" role="status">Loading${name === "stock" ? " company data" : ""}…</p>`;
  scrollTo(0, 0);
  if (!first) view.focus({ preventScroll: true });
  first = false;

  let searched = argument;
  try {
    searched = decodeURIComponent(argument);
  } catch {
    // A mistyped address can hold a stray %, so use it as it is.
  }

  try {
    if (name === "stock") await stockPage(view, signal, searched);
    else if (name === "learn") learnPage(view);
    else if (name === "method") methodPage(view);
    else await overviewPage(view, signal);
  } catch (error) {
    if (signal.aborted) return;
    if (name === "stock" && error.answered) return notCovered(searched, signal);
    view.innerHTML = `<div class="wrap loading" role="alert"><h2>ValuTrack is taking a moment</h2><p>${esc(error.message)}</p><p><a href="#/">Back to all companies</a></p></div>`;
  }
}

document.querySelector("#search").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = event.target.elements.ticker;
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  const ticker = await findTicker(text);
  const target = `#/stock/${encodeURIComponent(ticker)}`;
  if (location.hash === target) route();
  else location.hash = target;
});
addEventListener("hashchange", route);
route();
companies().then((list) => {
  document.querySelector("#companies").innerHTML = list.map((c) => `<option value="${esc(c.ticker)}">${esc(c.name)}</option>`).join("");
});
