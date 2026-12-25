import { esc } from "./format.js";
import { learnPage, methodPage } from "./learn.js";
import { overviewPage } from "./overview.js";
import { stockPage } from "./stock.js";

const view = document.querySelector("#view");
let current = new AbortController();
let first = true;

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

  try {
    if (name === "stock") await stockPage(view, signal, decodeURIComponent(argument));
    else if (name === "learn") learnPage(view);
    else if (name === "method") methodPage(view);
    else await overviewPage(view, signal);
  } catch (error) {
    if (signal.aborted) return;
    view.innerHTML = `<div class="wrap loading" role="alert"><h2>That didn't load</h2><p>${esc(error.message)}</p><p><a href="#/">Back to all companies</a></p></div>`;
  }
}

document.querySelector("#search").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = event.target.elements.ticker;
  const ticker = input.value.trim().toUpperCase();
  if (!ticker) return;
  input.value = "";
  const target = `#/stock/${encodeURIComponent(ticker)}`;
  if (location.hash === target) route();
  else location.hash = target;
});
addEventListener("hashchange", route);
route();
