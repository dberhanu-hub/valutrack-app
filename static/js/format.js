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
  // The free host can be restarting, so give it a few seconds before giving up.
  for (const wait of [1500, 4000, 0]) {
    let response;
    try {
      response = await fetch(path, { signal });
    } catch (error) {
      if (error.name === "AbortError") throw error;
    }
    const data = await response?.json().catch(() => undefined);
    if (response?.ok && data !== undefined) return data;
    if (data?.detail) {
      // ValuTrack itself answered, so asking again won't change anything.
      const error = new Error(typeof data.detail === "string" ? data.detail : "Those numbers are outside the range this tool covers.");
      error.answered = true;
      throw error;
    }
    if (wait) await new Promise((done) => setTimeout(done, wait));
    signal?.throwIfAborted();
  }
  throw new Error("The site may be waking up, or your connection dropped. Refresh the page in a minute.");
}
