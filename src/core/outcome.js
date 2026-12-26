// What can happen to an open position: where it breaks even, the most it can
// make and lose, and how likely a profit is. `position` comes from open().

import { cumulative, density } from './normal.js';
import { SPOT, weightOf, YEAR } from './trade.js';

// Prices worth checking between zero and "far beyond anything on screen".
// Even steps in the middle, wider steps outside.
const HIGHEST = 1e5;
const LADDER = [
  0,
  ...Array.from({ length: 20 }, (_, i) => 2 * (i + 1)),
  ...Array.from({ length: 480 }, (_, i) => 40.25 + i * 0.25),
  ...Array.from({ length: 60 }, (_, i) => 162 * 1.115 ** i),
].filter((price) => price < HIGHEST);

/** The ladder plus every strike, because profit at expiration bends there. */
function checkpoints(position) {
  const strikes = position.legs.filter((leg) => leg.kind !== 'shares').map((leg) => leg.strike);
  return [...new Set([...LADDER, ...strikes, HIGHEST])].sort((a, b) => a - b);
}

/** Close in on the point between a and b where `f` changes sign. */
function bisect(f, a, b) {
  const start = Math.sign(f(a));
  for (let i = 0; i < 60; i++) {
    const middle = (a + b) / 2;
    if (Math.sign(f(middle)) === start) a = middle;
    else b = middle;
  }
  return (a + b) / 2;
}

/** Stock prices where the position crosses from loss to profit or back. */
export function breakevens(position, day = position.span) {
  const f = (spot) => position.profit(spot, day);
  const found = [];
  let last = null; // the last price with a clear profit or loss
  for (const spot of checkpoints(position)) {
    const value = f(spot);
    if (Math.abs(value) < 1e-9) continue;
    if (last && Math.sign(value) !== Math.sign(last.value)) found.push(bisect(f, last.spot, spot));
    last = { spot, value };
  }
  return found;
}

/** How fast profit grows per dollar once the stock is very high. */
function slopeFarAbove(position) {
  return position.legs.reduce((sum, leg) => {
    if (leg.kind === 'put') return sum;
    const years = leg.kind === 'call' ? (leg.days - position.span) / YEAR : 0;
    return sum + weightOf(leg) * Math.exp(-position.dividend * years);
  }, 0);
}

/** Highest value of a smooth bump between a and b, by golden section. */
function peakBetween(f, a, b) {
  const ratio = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 60; i++) {
    const left = b - ratio * (b - a);
    const right = a + ratio * (b - a);
    if (f(left) < f(right)) a = left;
    else b = right;
  }
  return f((a + b) / 2);
}

/** Most and least profit on the day the first option expires. Infinity means no limit. */
export function extremes(position) {
  const at = (spot) => position.profit(spot, position.span);
  const spots = checkpoints(position);
  const values = spots.map(at);
  const slope = slopeFarAbove(position);
  const most = (direction) => {
    if (direction * slope > 1e-9) return direction * Infinity;
    let best = 0;
    for (let i = 1; i < spots.length; i++) if (direction * values[i] > direction * values[best]) best = i;
    if (best === 0 || best === spots.length - 1) return values[best];
    const refined = direction * peakBetween((spot) => direction * at(spot), spots[best - 1], spots[best + 1]);
    return direction * Math.max(direction * values[best], direction * refined);
  };
  return { gain: most(1), loss: most(-1) };
}

// The stock follows a lognormal walk with the same volatility, rate and dividend
// yield that price the options, so the odds and the prices agree with each other.
const drift = ({ rate, dividend, volNow }, years) => (rate - dividend - volNow ** 2 / 2) * years;

/** Chance that the stock is below `spot` after `day` days. */
export function chanceBelow(position, spot, day) {
  if (spot <= 0) return 0;
  const years = day / YEAR;
  return cumulative((Math.log(spot / SPOT) - drift(position, years)) / (position.volNow * Math.sqrt(years)));
}

/** Likelihood per dollar of finding the stock at `spot` after `day` days. */
export function likelihood(position, spot, day) {
  const years = day / YEAR;
  const spread = position.volNow * Math.sqrt(years);
  return density((Math.log(spot / SPOT) - drift(position, years)) / spread) / (spot * spread);
}

/** Prices one standard deviation down and up after `day` days. */
export function expectedMove(position, day) {
  const years = day / YEAR;
  const spread = position.volNow * Math.sqrt(years);
  return [-1, 1].map((s) => SPOT * Math.exp(drift(position, years) + s * spread));
}

/** Chance that the trade shows a profit when the first option expires. */
export function chanceOfProfit(position) {
  const edges = [0, ...breakevens(position), HIGHEST];
  let chance = 0;
  for (let i = 1; i < edges.length; i++) {
    // Any price strictly inside a region tells us the sign of the whole region.
    const inside = i === edges.length - 1 ? Math.max(edges[i - 1] * 2, SPOT) : (edges[i - 1] + edges[i]) / 2;
    if (position.profit(inside, position.span) <= 1e-9) continue;
    const upper = i === edges.length - 1 ? 1 : chanceBelow(position, edges[i], position.span);
    chance += upper - chanceBelow(position, edges[i - 1], position.span);
  }
  return chance;
}
