// A trade is up to six legs on one made-up $100 stock, plus the market it was
// opened in. A leg is { side, kind, strike, quantity, days }:
//   side      1 to buy, -1 to sell
//   kind      'call', 'put' or 'shares' (100 shares per quantity, opened at $100)
//   days      calendar days until the leg expires
// A trade is { legs, vol, jump, rate, dividend }. Volatilities and rates are in
// percent. `jump` is how many points volatility moved right after opening.

import { greeks, price } from './blackscholes.js';

export const SPOT = 100;
const CONTRACT = 100;
export const YEAR = 365;

export const LIMITS = {
  legs: 6,
  strike: { min: 50, max: 150 },
  quantity: { min: 1, max: 10 },
  days: { min: 5, max: 240 },
  span: { min: 5, max: 120 },
  vol: { min: 5, max: 100 },
  jump: { min: -20, max: 40 },
  rate: { min: 0, max: 10 },
  dividend: { min: 0, max: 8 },
};
const LOWEST_VOL_NOW = 3;

export const clamp = (value, { min, max }) => Math.min(max, Math.max(min, value));

/** Days until the first option expires. The landscape ends there. */
export function spanOf(legs) {
  const options = legs.filter((leg) => leg.kind !== 'shares');
  return Math.min(...(options.length ? options : legs).map((leg) => leg.days));
}

/** Move the first expiration and keep the gaps between expirations. */
export function withSpan(legs, span) {
  const shift = clamp(Math.round(span), LIMITS.span) - spanOf(legs);
  return legs.map((leg) => ({ ...leg, days: clamp(leg.days + shift, LIMITS.days) }));
}

/** Pull the first expiration back into range after a leg was edited. */
export function tidied(legs) {
  const span = spanOf(legs);
  return span === clamp(span, LIMITS.span) ? legs : withSpan(legs, span);
}

/** A landscape needs a day when something expires, so the last option has to stay. */
export const isLastOption = (legs, index) =>
  legs[index].kind !== 'shares' && legs.filter((leg) => leg.kind !== 'shares').length === 1;

/** Every buy becomes a sell and the other way around. */
export const flipped = (legs) => legs.map((leg) => ({ ...leg, side: -leg.side }));

/** Dollars gained by the whole leg when its price rises by one dollar. */
export const weightOf = (leg) => leg.side * leg.quantity * CONTRACT;

/**
 * Open the trade: pay today's fair price for every leg, then answer what the
 * position is worth at any stock price on any later day.
 */
export function open(trade) {
  const { legs } = trade;
  const rate = trade.rate / 100;
  const dividend = trade.dividend / 100;
  const volNow = Math.max(LOWEST_VOL_NOW, trade.vol + trade.jump) / 100;

  const option = (leg, spot, day, vol) => ({
    kind: leg.kind, strike: leg.strike, years: (leg.days - day) / YEAR, spot, rate, dividend, vol,
  });
  const paid = legs.map((leg) => (leg.kind === 'shares' ? SPOT : price(option(leg, SPOT, 0, trade.vol / 100))));
  const weights = legs.map(weightOf);

  return {
    legs, rate, dividend, volNow,
    span: spanOf(legs),
    paid,
    /** Dollars paid to open, not counting shares. Negative means money came in. */
    premium: legs.reduce((sum, leg, i) => sum + (leg.kind === 'shares' ? 0 : weights[i] * paid[i]), 0),

    /** Dollars gained since opening. */
    profit(spot, day) {
      let total = 0;
      for (let i = 0; i < legs.length; i++) {
        const now = legs[i].kind === 'shares' ? spot : price(option(legs[i], spot, day, volNow));
        total += weights[i] * (now - paid[i]);
      }
      return total;
    },

    /**
     * Dollars per dollar of stock (delta), change in delta per dollar (gamma),
     * dollars per calendar day (theta), dollars per point of volatility (vega).
     */
    greeks(spot, day) {
      const total = { delta: 0, gamma: 0, theta: 0, vega: 0 };
      legs.forEach((leg, i) => {
        if (leg.kind === 'shares') {
          total.delta += weights[i];
          return;
        }
        const g = greeks(option(leg, spot, day, volNow));
        total.delta += weights[i] * g.delta;
        total.gamma += weights[i] * g.gamma;
        total.theta += (weights[i] * g.theta) / YEAR;
        total.vega += (weights[i] * g.vega) / 100;
      });
      return total;
    },
  };
}
