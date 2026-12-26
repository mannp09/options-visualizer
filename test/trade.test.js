import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, recognize } from '../src/content/presets.js';
import { flipped, isLastOption, LIMITS, open, spanOf, tidied, withSpan } from '../src/core/trade.js';
import { breakevens, chanceBelow, chanceOfProfit, expectedMove, extremes, likelihood } from '../src/core/outcome.js';

const MARKET = { vol: 25, jump: 0, rate: 4, dividend: 0 };
const preset = (id) => PRESETS.find((p) => p.id === id).legs;
const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `got ${actual}, expected ${expected}`);

test('every trade opens flat: no profit at $100 on day zero', () => {
  for (const { legs } of PRESETS) near(open({ ...MARKET, legs }).profit(100, 0), 0, 1e-9);
});

test('iron condor: most profit is the credit, most loss is the width minus the credit', () => {
  const position = open({ ...MARKET, legs: preset('iron-condor') });
  const credit = -position.premium;
  assert.ok(credit > 0);
  const { gain, loss } = extremes(position);
  near(gain, credit, 1e-6);
  near(loss, credit - 500, 1e-6);
  const [low, high] = breakevens(position);
  near(low, 95 - credit / 100, 1e-6);
  near(high, 105 + credit / 100, 1e-6);
});

test('unlimited sides are reported as unlimited', () => {
  const call = open({ ...MARKET, legs: preset('long-call') });
  assert.equal(extremes(call).gain, Infinity);
  near(extremes(call).loss, -call.premium, 1e-6);
  assert.equal(extremes(open({ ...MARKET, legs: flipped(preset('strangle')) })).loss, -Infinity);
  const covered = extremes(open({ ...MARKET, legs: preset('covered-call') }));
  assert.ok(Number.isFinite(covered.gain) && Number.isFinite(covered.loss));
});

test('butterfly peaks exactly at the middle strike', () => {
  const position = open({ ...MARKET, legs: preset('butterfly') });
  near(extremes(position).gain, position.profit(100, position.span), 1e-9);
  near(extremes(position).gain, 800 - position.premium, 1e-6);
});

test('calendar: the later option still has value when the first one expires', () => {
  const position = open({ ...MARKET, legs: preset('calendar') });
  assert.equal(position.span, 30);
  assert.ok(position.premium > 0);
  const { gain, loss } = extremes(position);
  near(gain, position.profit(100, 30), 3); // the peak sits at the shared strike
  assert.ok(gain > 0);
  near(loss, -position.premium, 1e-6); // a call calendar cannot lose more than it cost
  assert.equal(breakevens(position).length, 2);
});

test('calendar gains from a volatility jump and a straddle seller loses', () => {
  const after = (legs) => open({ ...MARKET, legs, jump: 15 }).profit(100, 0);
  assert.ok(after(preset('calendar')) > 0);
  assert.ok(after(flipped(preset('straddle'))) < 0);
});

test('position Greeks are the slopes of the profit surface', () => {
  for (const { legs } of PRESETS) {
    const trade = { ...MARKET, dividend: 2, legs };
    const position = open(trade);
    const g = position.greeks(97, 11);
    const p = (spot, day) => position.profit(spot, day);
    near(g.delta, (p(97.01, 11) - p(96.99, 11)) / 0.02, 0.01);
    near(g.gamma, (p(97.1, 11) - 2 * p(97, 11) + p(96.9, 11)) / 0.01, 0.02);
    near(g.theta, (p(97, 11.01) - p(97, 10.99)) / 0.02, 0.01);
    const higher = open({ ...trade, jump: 0.01 }).profit(97, 11);
    const lower = open({ ...trade, jump: -0.01 }).profit(97, 11);
    near(g.vega, (higher - lower) / 0.02, 0.01);
  }
});

test('the odds are a proper distribution and the expected move holds 68% of it', () => {
  const position = open({ ...MARKET, legs: preset('long-call') });
  const [low, high] = expectedMove(position, 30);
  near(chanceBelow(position, high, 30) - chanceBelow(position, low, 30), 0.6827, 1e-4);
  let total = 0;
  for (let spot = 40; spot < 200; spot += 0.05) total += likelihood(position, spot, 30) * 0.05;
  near(total, 1, 1e-4);
});

test('a trade and its opposite share the odds', () => {
  for (const { legs } of PRESETS) {
    const mine = chanceOfProfit(open({ ...MARKET, legs }));
    const theirs = chanceOfProfit(open({ ...MARKET, legs: flipped(legs) }));
    near(mine + theirs, 1, 1e-9);
  }
});

test('changing the days moves every expiration together', () => {
  const longer = withSpan(preset('calendar'), 45);
  assert.deepEqual(longer.map((leg) => leg.days), [45, 75]);
  assert.equal(spanOf(withSpan(preset('calendar'), 9999)), LIMITS.span.max);
});

test('edited legs always leave a usable first expiration', () => {
  const far = preset('straddle').map((leg) => ({ ...leg, days: 240 }));
  assert.equal(spanOf(tidied(far)), LIMITS.span.max);
  assert.equal(tidied(preset('calendar')), tidied(preset('calendar')));
  assert.equal(isLastOption(preset('covered-call'), 1), true);
  assert.equal(isLastOption(preset('covered-call'), 0), false);
  assert.equal(isLastOption(preset('straddle'), 0), false);
});

test('presets are recognized after their strikes move, and flipped ones get their own name', () => {
  for (const { id, name, opposite, legs } of PRESETS) {
    assert.deepEqual(recognize(legs), { id, name });
    assert.deepEqual(recognize(flipped(legs)), { id, name: opposite });
  }
  const moved = preset('iron-condor').map((leg, i) => ({ ...leg, strike: [82, 93, 101, 117][i] }));
  assert.equal(recognize(moved).name, 'Iron Condor');
  const doubled = preset('straddle').map((leg) => ({ ...leg, quantity: 2 }));
  assert.equal(recognize(doubled).name, 'Long Straddle');
  assert.equal(recognize([...preset('long-call'), ...preset('long-put')].map((leg, i) => ({ ...leg, strike: 100 + i }))).name, 'Custom Trade');
});
