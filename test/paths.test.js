import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/content/presets.js';
import { chanceOfProfit } from '../src/core/outcome.js';
import { bin, explain, STEPS_PER_DAY, Tally, walk } from '../src/core/paths.js';
import { open } from '../src/core/trade.js';

const MARKET = { vol: 25, jump: 0, rate: 4, dividend: 0 };
const near = (actual, expected, tolerance, note = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${note} got ${actual}, expected ${expected}`);

test('the same seed walks the same way and another seed does not', () => {
  const position = open({ ...MARKET, legs: PRESETS[0].legs });
  assert.deepEqual(walk(position, 7), walk(position, 7));
  assert.notDeepEqual(walk(position, 7), walk(position, 8));
  assert.equal(walk(position, 7).length, 30 * STEPS_PER_DAY + 1);
  assert.equal(walk(position, 7)[0], 100);
});

test('walks have the drift and volatility they were asked for', () => {
  const position = open({ ...MARKET, legs: PRESETS[0].legs });
  const logs = Array.from({ length: 20000 }, (_, seed) => Math.log(walk(position, seed, 1).at(-1) / 100));
  const mean = logs.reduce((a, b) => a + b) / logs.length;
  const spread = Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / logs.length);
  const years = 30 / 365;
  near(mean, (0.04 - 0.25 ** 2 / 2) * years, 0.0021);
  near(spread, 0.25 * Math.sqrt(years), 0.0015);
});

test('simulated wins converge to the computed chance of profit for every preset', () => {
  const runs = 20000;
  for (const { id, legs } of PRESETS) {
    const position = open({ ...MARKET, legs });
    const tally = new Tally();
    for (let seed = 0; seed < runs; seed++) {
      const ending = walk(position, seed, 0.1).at(-1);
      tally.add(ending, position.profit(ending, position.span));
    }
    const chance = chanceOfProfit(position);
    const error = Math.sqrt((chance * (1 - chance)) / runs);
    near(tally.winRate, chance, 4 * error, id);
  }
});

test('odds are not an edge: a fairly priced trade averages close to nothing', () => {
  const position = open({ ...MARKET, rate: 0, legs: PRESETS.find((p) => p.id === 'iron-condor').legs });
  const tally = new Tally();
  for (let seed = 0; seed < 20000; seed++) {
    const ending = walk(position, seed, 0.1).at(-1);
    tally.add(ending, position.profit(ending, position.span));
  }
  assert.ok(chanceOfProfit(position) > 0.6);
  near(tally.average, 0, 6);
});

test('time and price moves add up to the profit at every step', () => {
  for (const { legs } of PRESETS) {
    const position = open({ ...MARKET, jump: 5, legs });
    const { profit, time, moves } = explain(position, walk(position, 3));
    for (let i = 0; i < profit.length; i++) near(profit[0] + time[i] + moves[i], profit[i], 1e-8);
  }
});

test('time helps the option seller and price moves cost them', () => {
  const position = open({ ...MARKET, legs: PRESETS.find((p) => p.id === 'straddle').legs.map((leg) => ({ ...leg, side: -1 })) });
  let time = 0;
  let moves = 0;
  for (let seed = 0; seed < 300; seed++) {
    const parts = explain(position, walk(position, seed));
    time += parts.time.at(-1);
    moves += parts.moves.at(-1);
  }
  assert.ok(time > 0 && moves < 0);
});

test('bins count what falls inside and skip the rest', () => {
  assert.deepEqual(bin([80, 80.5, 99.99, 100, 119.9, 120, 79], 80, 120, 2), [3, 2]);
});
