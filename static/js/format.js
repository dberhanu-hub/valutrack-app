// Text and number helpers shared by every page.

const isNumber = (n) => typeof n === "number" && Number.isFinite(n);

/** Escape text from the API before it joins an HTML string. */
export const esc = (text) =>
  String(text ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const money = (n, currency = "USD") =>
  isNumber(n) ? n.toLocaleString("en-US", { style: "currency", currency: currency || "USD" }) : "–";

export const bigMoney = (n, currency = "USD") =>
  isNumber(n)
    ? n.toLocaleString("en-US", {
        style: "currency",
        currency: currency || "USD",
        notation: "compact",
        maximumFractionDigits: 1,
      })
    : "–";

export const percent = (n, digits = 1) =>
  isNumber(n) ? `${(n * 100).toFixed(digits).replace("-", "−")}%` : "–";

export const plain = (n, digits = 1) => (isNumber(n) ? n.toFixed(digits) : "–");

export const when = (iso) =>
  iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "an unknown time";

export async function getJson(path, signal) {
  let response;
  try {
    response = await fetch(path, { signal });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new Error("Can't reach ValuTrack right now. Check your connection and try again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : "Something went wrong. Try again in a minute.");
  }
  return data;
}
