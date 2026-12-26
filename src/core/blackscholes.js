// Black-Scholes-Merton: one European option on a stock with a constant
// volatility, a constant interest rate and a continuous dividend yield.
// Time is in years. Rate, dividend yield and volatility are decimals.

import { cumulative, density } from './normal.js';

const sign = (kind) => (kind === 'call' ? 1 : -1);

/** What the option is worth the moment it expires. */
export const payoff = (kind, spot, strike) => Math.max(0, sign(kind) * (spot - strike));

/** Fair price. With no time left this is the payoff. */
export function price({ kind, spot, strike, years, rate, dividend, vol }) {
  if (years <= 0) return payoff(kind, spot, strike);
  const s = sign(kind);
  const cash = strike * Math.exp(-rate * years);
  if (spot <= 0) return kind === 'put' ? cash : 0;
  const stock = spot * Math.exp(-dividend * years);
  const spread = vol * Math.sqrt(years);
  if (spread <= 0) return Math.max(0, s * (stock - cash));
  const d1 = Math.log(stock / cash) / spread + spread / 2;
  return s * (stock * cumulative(s * d1) - cash * cumulative(s * (d1 - spread)));
}

/**
 * How the price responds to each input, per unit of that input:
 * delta and gamma per dollar of stock, theta per year, vega per 1.00 of volatility.
 */
export function greeks({ kind, spot, strike, years, rate, dividend, vol }) {
  const s = sign(kind);
  const spread = vol * Math.sqrt(Math.max(0, years));
  if (spread <= 0 || spot <= 0) {
    return { delta: s * (spot - strike) > 0 ? s : 0, gamma: 0, theta: 0, vega: 0 };
  }
  const stock = spot * Math.exp(-dividend * years);
  const cash = strike * Math.exp(-rate * years);
  const d1 = Math.log(stock / cash) / spread + spread / 2;
  const bell = density(d1);
  const above = cumulative(s * d1);
  const below = cumulative(s * (d1 - spread));
  return {
    delta: (s * stock * above) / spot,
    gamma: (stock * bell) / (spot * spot * spread),
    theta: (-stock * bell * vol) / (2 * Math.sqrt(years)) + s * (dividend * stock * above - rate * cash * below),
    vega: stock * bell * Math.sqrt(years),
  };
}

const LOWEST_VOL = 1e-4;
const HIGHEST_VOL = 5;

/**
 * The volatility that explains a quoted price, or null when no volatility can.
 * Price rises with volatility, so a bracket always closes in. Newton's method
 * does most of the work and bisection steps in when a jump would leave the bracket.
 */
export function impliedVol(quote, option) {
  let low = LOWEST_VOL;
  let high = HIGHEST_VOL;
  if (!(option.years > 0)) return null;
  if (!(quote > price({ ...option, vol: low })) || !(quote < price({ ...option, vol: high }))) return null;
  let vol = 0.3;
  for (let i = 0; i < 100; i++) {
    const miss = price({ ...option, vol }) - quote;
    if (Math.abs(miss) < 1e-10) break;
    if (miss > 0) high = vol;
    else low = vol;
    const next = vol - miss / greeks({ ...option, vol }).vega;
    vol = next > low && next < high ? next : (low + high) / 2;
  }
  return vol;
}
