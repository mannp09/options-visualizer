// Random price walks. The same seed always gives the same walk.

import { SPOT, YEAR } from './trade.js';

export const STEPS_PER_DAY = 2;

/** Mulberry32: a small, fast generator of numbers from 0 up to 1. */
function generator(seed) {
  let state = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bell-curve draws, two at a time (Box and Muller). */
function bellDraws(seed) {
  const random = generator(seed);
  let spare = null;
  return () => {
    if (spare !== null) {
      const kept = spare;
      spare = null;
      return kept;
    }
    const radius = Math.sqrt(-2 * Math.log(1 - random()));
    const angle = 2 * Math.PI * random();
    spare = radius * Math.sin(angle);
    return radius * Math.cos(angle);
  };
}

/**
 * One walk from today to the first expiration, as evenly spaced prices.
 * Each step is an exact draw from the lognormal model, so step size adds no error.
 */
export function walk(position, seed, stepsPerDay = STEPS_PER_DAY) {
  const steps = Math.max(1, Math.round(position.span * stepsPerDay));
  const years = position.span / YEAR / steps;
  const drift = (position.rate - position.dividend - position.volNow ** 2 / 2) * years;
  const spread = position.volNow * Math.sqrt(years);
  const draw = bellDraws(seed);
  const prices = new Float64Array(steps + 1);
  prices[0] = SPOT;
  for (let i = 1; i <= steps; i++) prices[i] = prices[i - 1] * Math.exp(drift + spread * draw());
  return prices;
}

/**
 * Split the profit of a walk into what the calendar did and what the stock did.
 * Each step first lets time pass at the old price, then moves the price. The two
 * parts, plus the profit on day zero, always add up to the profit exactly.
 */
export function explain(position, prices) {
  const steps = prices.length - 1;
  const dayAt = (i) => (position.span * i) / steps;
  const profit = new Float64Array(steps + 1);
  const time = new Float64Array(steps + 1);
  const moves = new Float64Array(steps + 1);
  profit[0] = position.profit(prices[0], 0);
  for (let i = 1; i <= steps; i++) {
    const waited = position.profit(prices[i - 1], dayAt(i));
    profit[i] = position.profit(prices[i], dayAt(i));
    time[i] = time[i - 1] + waited - profit[i - 1];
    moves[i] = moves[i - 1] + profit[i] - waited;
  }
  return { profit, time, moves };
}

/** Running totals for many finished walks. */
export class Tally {
  constructor() {
    this.count = 0;
    this.wins = 0;
    this.total = 0;
    this.endings = [];
  }

  add(ending, profit) {
    this.count++;
    this.total += profit;
    if (profit > 0) this.wins++;
    this.endings.push(ending);
  }

  get winRate() {
    return this.count ? this.wins / this.count : 0;
  }

  get average() {
    return this.count ? this.total / this.count : 0;
  }
}

/** Count endings into equal bins from low to high. Endings outside are left out. */
export function bin(endings, low, high, bins) {
  const counts = new Array(bins).fill(0);
  for (const ending of endings) {
    const index = Math.floor(((ending - low) / (high - low)) * bins);
    if (index >= 0 && index < bins) counts[index]++;
  }
  return counts;
}
