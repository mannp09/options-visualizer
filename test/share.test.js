import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/content/presets.js';
import { parseHash, toHash } from '../src/core/share.js';

const MARKET = { vol: 25, jump: 0, rate: 4, dividend: 0, color: 'profit' };

test('every preset survives a round trip through the address', () => {
  for (const { legs } of PRESETS) {
    const state = { ...MARKET, legs, vol: 33, jump: -5, dividend: 1.5, color: 'theta' };
    assert.deepEqual(parseHash(toHash(state)), state);
  }
});

test('broken addresses give nothing, never an error', () => {
  for (const hash of ['', '#', '#top', '#legs=', '#legs=x', '#legs=b1c100', '#legs=b1c100x30.', '#legs=b0c100x30', '#legs=b1c999x30',
    '#legs=b1c100x0', '#legs=b1c100x999', '#legs=b1s100x30', '#legs=<img>', '#%E0%A4%A', '#legs=b1c100x3',
    `#legs=${Array(7).fill('b1c100x30').join('.')}`]) {
    assert.deepEqual(parseHash(hash), {}, hash);
  }
});

test('out-of-range market values are pulled back in and nonsense is dropped', () => {
  assert.deepEqual(parseHash('#legs=b1c100x30&vol=999&jump=-90&rate=abc&dividend=1e5&color=__proto__'), {
    legs: [{ side: 1, quantity: 1, kind: 'call', strike: 100, days: 30 }], vol: 100, jump: -20,
  });
});
