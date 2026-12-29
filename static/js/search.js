// Turns what people type, a ticker or a company name, into a company ValuTrack has.
import { getJson } from "./format.js";

const ALSO_KNOWN_AS = {
  google: "GOOGL", youtube: "GOOGL", facebook: "META", instagram: "META", whatsapp: "META",
  "coca cola": "KO", coke: "KO", chase: "JPM", "jp morgan": "JPM", mcdonalds: "MCD",
};
const POPULAR = ["AAPL", "NVDA", "NFLX", "DIS", "NKE"];

let loading;
/** Companies that load even when live data is down. Empty if the list can't be fetched. */
export function companies() {
  loading ??= getJson("api/companies").catch(() => {
    loading = undefined;
    return [];
  });
  return loading;
}

const simplify = (text) =>
  text.toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").replace(/^the /, "").trim();

/** Companies whose name fits the text, best first. */
function byName(list, text) {
  const wanted = simplify(text);
  if (wanted.length < 2) return [];
  const score = ({ name }) => {
    const plain = simplify(name);
    if (plain === wanted) return 0;
    if (plain.startsWith(`${wanted} `)) return 1;
    if (plain.startsWith(wanted)) return 2;
    return ` ${plain}`.includes(` ${wanted}`) ? 3 : 9;
  };
  return list
    .map((company) => ({ company, rank: score(company) }))
    .filter(({ rank }) => rank < 9)
    .sort((a, b) => a.rank - b.rank || a.company.name.length - b.company.name.length)
    .map(({ company }) => company);
}

/** The ticker to open for a search. Falls back to the text itself. */
export async function findTicker(text) {
  const list = await companies();
  const upper = text.trim().toUpperCase().replace("-", ".");
  if (list.some(({ ticker }) => ticker === upper)) return upper;
  if (ALSO_KNOWN_AS[simplify(text)]) return ALSO_KNOWN_AS[simplify(text)];
  const [best] = byName(list, text);
  // Two or three letters could be a ticker that isn't covered, so only accept a whole word.
  const certain = best && (text.trim().length > 3 || simplify(best.name).startsWith(`${simplify(text)} `));
  return certain ? best.ticker : upper;
}

/** A few companies to offer when a search finds nothing. */
export async function suggestions(text) {
  const list = await companies();
  const near = list.filter(({ ticker }) => text.length > 1 && ticker.startsWith(text.slice(0, 2).toUpperCase())).slice(0, 3);
  const popular = list.filter(({ ticker }) => POPULAR.includes(ticker));
  return [...new Set([...byName(list, text).slice(0, 3), ...near, ...popular])].slice(0, 6);
}
