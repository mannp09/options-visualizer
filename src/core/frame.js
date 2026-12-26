// How much of the world to show: the price range, the profit range and round
// numbers for the axes.

import { breakevens } from './outcome.js';
import { SPOT, YEAR } from './trade.js';

const HALF_WIDTHS = [15, 20, 25, 30, 40, 50, 60];

/** Dollars shown on each side of $100: likely prices, every strike, near breakevens. */
export function halfWidth(position) {
  const likely = 2.5 * SPOT * position.volNow * Math.sqrt(position.span / YEAR);
  const strikes = position.legs
    .filter((leg) => leg.kind !== 'shares')
    .map((leg) => Math.abs(leg.strike - SPOT) * 1.4);
  const crossings = breakevens(position)
    .map((price) => Math.abs(price - SPOT) * 1.15)
    .filter((distance) => distance < 40);
  const need = Math.max(likely, ...strikes, ...crossings);
  return HALF_WIDTHS.find((half) => half >= need) ?? HALF_WIDTHS.at(-1);
}

/** Lowest and highest profit inside the shown prices, always including zero. */
export function profitRange(position, half) {
  let low = 0;
  let high = 0;
  const strikes = position.legs.map((leg) => leg.strike).filter((strike) => Math.abs(strike - SPOT) <= half);
  const prices = [...Array.from({ length: 41 }, (_, i) => SPOT + half * (i / 20 - 1)), ...strikes];
  for (const part of [0, 0.25, 0.5, 0.75, 0.9, 1]) {
    for (const price of prices) {
      const value = position.profit(price, part * position.span);
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  }
  return { low, high };
}

/**
 * The window onto the landscape: { half, low, high }. While a control is held the
 * window stays where it is, so the hill moves and the axes do not. When the hill
 * outgrows it, the window opens up with room to spare so it does not chase the hand.
 */
export function frameFor(position, held = null) {
  const half = held ? held.half : halfWidth(position);
  const { low, high } = profitRange(position, half);
  if (held) {
    const room = held.high - held.low;
    const fits = low > held.low - 0.15 * room && high < held.high + 0.3 * room && high - low > 0.35 * room;
    return fits ? held : { half, low: low * 1.3, high: high * 1.3 };
  }
  return { half, low, high };
}

/** The size of a typical strong value of each Greek, to scale its colors. */
export function greekPeaks(position, half) {
  const seen = { delta: [], gamma: [], theta: [], vega: [] };
  for (const part of [0, 0.2, 0.4, 0.6, 0.75, 0.88, 0.96]) {
    for (let i = 0; i <= 40; i++) {
      const g = position.greeks(SPOT + half * (i / 20 - 1), part * position.span);
      for (const name of Object.keys(seen)) seen[name].push(Math.abs(g[name]));
    }
  }
  const strong = (list) => list.sort((a, b) => a - b)[Math.floor(list.length * 0.97)];
  return Object.fromEntries(Object.entries(seen).map(([name, list]) => [name, Math.max(strong(list), 1e-6)]));
}

/** A round step (1, 2, 2.5 or 5 times a power of ten) that gives about `count` ticks. */
export function roundStep(span, count) {
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const lead = rough / power;
  return power * ([1, 2, 2.5, 5].find((step) => step >= lead - 1e-9) ?? 10);
}

/** Multiples of `step` from low to high. */
export function ticks(low, high, step) {
  const list = [];
  for (let i = Math.ceil(low / step - 1e-9); i * step <= high + step * 1e-9; i++) list.push(i * step);
  return list;
}

/** Whole days to label between today and expiration, with room around both ends. */
export function dayTicks(span) {
  const step = [1, 2, 5, 7, 10, 15, 30].find((days) => span / days <= 5) ?? 30;
  return ticks(step, span - step * 0.6, step);
}
