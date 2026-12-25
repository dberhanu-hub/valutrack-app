// Small SVG charts, drawn at the width of their container.

import { bigMoney, money } from "./format.js";

function onResize(svg, draw) {
  let width = 0;
  const observer = new ResizeObserver(() => {
    if (!svg.isConnected) return observer.disconnect();
    if (svg.clientWidth !== width) draw((width = svg.clientWidth));
  });
  observer.observe(svg);
}

export function priceChart(svg, readout, prices, currency) {
  const height = 210;
  const closes = prices.map(([, close]) => close);
  const low = Math.min(...closes);
  const high = Math.max(...closes);
  const day = (date) =>
    new Date(`${date}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const rest = `Low ${money(low, currency)}, high ${money(high, currency)}`;
  let x, y;

  onResize(svg, (width) => {
    x = (i) => (i / (prices.length - 1)) * width;
    y = (close) => 12 + (1 - (close - low) / (high - low || 1)) * (height - 42);
    const line = closes.map((close, i) => `${x(i).toFixed(1)},${y(close).toFixed(1)}`).join(" ");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("height", height);
    svg.innerHTML = `
      <polyline points="${line}" fill="none" stroke="var(--green)" stroke-width="2.5" stroke-linejoin="round"/>
      <line class="cursor" y1="0" y2="${height - 26}" stroke="var(--white)" visibility="hidden"/>
      <text x="0" y="${height - 4}">${day(prices[0][0])}</text>
      <text x="${width}" y="${height - 4}" text-anchor="end">${day(prices.at(-1)[0])}</text>`;
  });

  readout.textContent = rest;
  svg.addEventListener("pointermove", (event) => {
    const box = svg.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    const i = Math.round(share * (prices.length - 1));
    const cursor = svg.querySelector(".cursor");
    cursor.setAttribute("x1", x(i));
    cursor.setAttribute("x2", x(i));
    cursor.setAttribute("visibility", "visible");
    readout.textContent = `${day(prices[i][0])}: ${money(prices[i][1], currency)}`;
  });
  svg.addEventListener("pointerleave", () => {
    svg.querySelector(".cursor").setAttribute("visibility", "hidden");
    readout.textContent = rest;
  });
}

export function cashChart(svg, history, currency) {
  const height = 210;
  onResize(svg, (width) => {
    const values = history.map(([, value]) => value);
    const top = Math.max(0, ...values);
    const bottom = Math.min(0, ...values);
    const y = (value) => 26 + ((top - value) / (top - bottom || 1)) * (height - 74);
    const slot = width / history.length;
    const bar = Math.min(84, slot * 0.62);
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("height", height);
    svg.innerHTML = history
      .map(([year, value], i) => {
        const center = slot * (i + 0.5);
        const label = value < 0 ? y(value) + 16 : y(value) - 8;
        return `
          <rect x="${center - bar / 2}" y="${Math.min(y(0), y(value))}" width="${bar}" rx="3"
            height="${Math.max(2, Math.abs(y(0) - y(value)))}" fill="var(--${value < 0 ? "red" : "green"})"/>
          <text x="${center}" y="${label}" text-anchor="middle" style="fill:var(--white);font-weight:600">${bigMoney(value, currency)}</text>
          <text x="${center}" y="${height - 4}" text-anchor="middle">${year}</text>`;
      })
      .join("");
  });
}
