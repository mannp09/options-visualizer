import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/content/presets.js';
import { dayTicks, halfWidth, profitRange, roundStep, ticks } from '../src/core/frame.js';
import { spread } from '../src/core/spread.js';
import { open } from '../src/core/trade.js';

test('the view always holds every strike and zero profit', () => {
  for (const vol of [5, 25, 100]) {
    for (const { legs } of PRESETS) {
      const position = open({ vol, jump: 0, rate: 4, dividend: 0, legs });
      const half = halfWidth(position);
      for (const leg of legs) assert.ok(Math.abs(leg.strike - 100) < half);
      const { low, high } = profitRange(position, half);
      assert.ok(low <= 0 && high >= 0 && high > low);
    }
  }
});

test('axis steps are round numbers', () => {
  assert.equal(roundStep(500, 5), 100);
  assert.equal(roundStep(1730, 5), 500);
  assert.equal(roundStep(0.9, 4), 0.25);
  assert.deepEqual(ticks(-120, 210, 100), [-100, 0, 100, 200]);
});

test('day labels stay clear of both ends', () => {
  for (const span of [5, 14, 30, 45, 90, 120]) {
    const days = dayTicks(span);
    assert.ok(days.length >= 1 && days.length <= 5, `${span}: ${days}`);
    assert.ok(days.every((day) => day > 0 && day < span));
  }
});

test('grips spread apart just enough and stay centered on their strikes', () => {
  assert.deepEqual(spread([10, 100], 50), [10, 100]);
  assert.deepEqual(spread([100, 100], 50), [75, 125]);
  assert.deepEqual(spread([90, 100, 110, 400], 50), [50, 100, 150, 400]);
  assert.deepEqual(spread([], 50), []);
});
