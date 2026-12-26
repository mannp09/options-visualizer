// Four puzzles. Each one starts from a trade that fails and lists goals the
// model can check. A goal gets the open position, the trade behind it and the
// marker { spot, day }, and returns whether it is met and the number to show.

import { chanceOfProfit, extremes } from '../core/outcome.js';
import { open, SPOT } from '../core/trade.js';

const leg = (side, kind, strike, days = 30, quantity = 1) => ({ side, kind, strike, quantity, days });
const MARKET = { vol: 25, jump: 0, rate: 4, dividend: 0 };
const START = { spot: SPOT, day: 0 };

const JUMP = 15;
const LOSS_CAP = 300;

/** The whole day on which theta pays the most while the stock stays at `spot`. */
export function bestThetaDay(position, spot) {
  let best = 0;
  for (let day = 1; day < position.span; day++) {
    if (position.greeks(spot, day).theta > position.greeks(spot, best).theta) best = day;
  }
  return best;
}

const still = (text, least) => ({
  text,
  check: ({ position }) => {
    const value = position.profit(SPOT, position.span);
    return { met: value >= least, value };
  },
});

export const CHALLENGES = [
  {
    id: 'nothing',
    title: 'Win if Nothing Happens',
    brief: 'You own a straddle. It needs the stock to move. Build a trade that wants it to sit still.',
    start: { ...MARKET, legs: [leg(1, 'put', 100), leg(1, 'call', 100)] },
    marker: { spot: SPOT, day: 30 },
    color: 'profit',
    goals: [
      still('Stock ends at $100: make $100 or more', 100),
      {
        text: 'Never lose more than $500',
        check: ({ position }) => {
          const value = extremes(position).loss;
          return { met: value >= -500, value };
        },
      },
    ],
    hint: 'Sell the options near $100, then buy cheaper ones further out as a safety net.',
    lesson: 'You sold time. Every quiet day moves a little of the premium to your side.',
  },
  {
    id: 'jump',
    title: 'Survive a Volatility Jump',
    brief: `You sold the 95 put and the 105 call. Tomorrow volatility jumps ${JUMP} points. Keep both strikes and survive it.`,
    start: { ...MARKET, legs: [leg(-1, 'put', 95), leg(-1, 'call', 105)] },
    marker: { ...START, day: 1 },
    color: 'vega',
    goals: [
      {
        text: 'Use only the 95 and 105 strikes',
        check: ({ position }) => {
          const strikes = new Set(position.legs.map((l) => (l.kind === 'shares' ? 'shares' : l.strike)));
          return { met: strikes.size === 2 && strikes.has(95) && strikes.has(105) };
        },
      },
      {
        text: `Tomorrow, ${JUMP} points higher: no loss`,
        check: ({ trade }) => {
          const value = open({ ...trade, vol: MARKET.vol, jump: JUMP }).profit(SPOT, 1);
          return { met: value >= 0, value };
        },
      },
      {
        text: 'No jump, stock ends at $100: no loss',
        check: ({ trade }) => {
          const position = open({ ...trade, vol: MARKET.vol, jump: 0 });
          const value = position.profit(SPOT, position.span);
          return { met: value >= 0, value };
        },
      },
    ],
    hint: 'Options with more time gain more when volatility rises. Add the same strikes, bought, with a later expiration.',
    lesson: 'Two calendars. The long options carry more vega than the short ones, so the jump helps, and the short ones still decay first.',
  },
  {
    id: 'cap',
    title: `Cap the Loss at $${LOSS_CAP}`,
    brief: 'You sold a put. It usually wins, but a crash would cost thousands. Put a floor under it.',
    start: { ...MARKET, legs: [leg(-1, 'put', 95)] },
    marker: { spot: 88, day: 30 },
    color: 'profit',
    goals: [
      {
        text: `Lose $${LOSS_CAP} at most`,
        check: ({ position }) => {
          const value = extremes(position).loss;
          return { met: value >= -LOSS_CAP, value };
        },
      },
      {
        text: 'Keep the chance of profit at 70% or more',
        check: ({ position }) => {
          const value = chanceOfProfit(position);
          return { met: value >= 0.7, value, chance: true };
        },
      },
    ],
    hint: 'Buy a put a few dollars below the one you sold. The gap between the strikes sets the loss.',
    lesson: 'The put you bought costs part of the premium and takes over all of the crash.',
  },
  {
    id: 'theta',
    title: 'Find Where Theta Peaks',
    brief: 'This condor earns theta every day. Leave the stock at $100 and find the day it pays the most.',
    start: { ...MARKET, legs: [leg(1, 'put', 90), leg(-1, 'put', 95), leg(-1, 'call', 105), leg(1, 'call', 110)] },
    marker: START,
    color: 'theta',
    goals: [
      {
        text: 'Keep the marker at $100',
        check: ({ marker }) => ({ met: Math.abs(marker.spot - SPOT) <= 0.5 }),
      },
      {
        text: 'Stand on the best day for theta',
        check: ({ position, marker }) => ({
          met: Math.abs(marker.day - bestThetaDay(position, SPOT)) <= 0.5,
          value: position.greeks(marker.spot, marker.day).theta,
          daily: true,
        }),
      },
    ],
    hint: 'Drag the day slider and watch theta. It rises, then fades before the end.',
    lesson: 'With the stock between the strikes, the options run out of value to lose before the last day. At a short strike, theta would keep climbing.',
  },
];

/** Check every goal: { goals: [{ text, met, value }], solved }. */
export function judge(challenge, trade, marker) {
  const position = open(trade);
  const goals = challenge.goals.map((goal) => ({ text: goal.text, ...goal.check({ position, trade, marker }) }));
  return { goals, solved: goals.every((goal) => goal.met) };
}
