import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../src/content/presets.js';
import { frameFor } from '../src/core/frame.js';
import { Morph, SLOTS } from '../src/core/morph.js';
import { Session } from '../src/core/session.js';
import { open } from '../src/core/trade.js';

const MARKET = { vol: 25, jump: 5, rate: 4, dividend: 1 };
const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `got ${actual}, expected ${expected}`);

const aim = (morph, legs, market = MARKET) => {
  const position = open({ ...market, legs });
  morph.aim(position, market.vol / 100, frameFor(position));
  return position;
};

test('the drawn hill ends exactly on the real one', () => {
  const morph = new Morph();
  for (const { legs } of PRESETS) {
    const position = aim(morph, legs);
    for (let i = 0; i < 200 && !morph.settled; i++) morph.step(1 / 60);
    assert.ok(morph.settled);
    assert.equal(morph.slots.length, legs.length);
    for (const [spot, day] of [[91, 0], [100, 12], [106, 30]]) near(morph.profit(spot, day), position.profit(spot, day), 1e-8);
  }
});

test('the hill never jumps between frames, even when interrupted', () => {
  const morph = new Morph();
  aim(morph, PRESETS[0].legs);
  morph.step(Infinity);
  let last = morph.profit(110, 10);
  for (let frame = 0; frame < 400; frame++) {
    if (frame % 7 === 0) aim(morph, PRESETS[(frame / 7) % PRESETS.length].legs);
    near(morph.profit(110, 10), last, 0.5); // aiming alone moves nothing you can see
    morph.step(1 / 60);
    const next = morph.profit(110, 10);
    assert.ok(Math.abs(next - last) < 260, `jumped by ${next - last}`);
    assert.ok(morph.slots.length <= SLOTS);
    last = next;
  }
});

test('moving a strike slides the leg and does not replace it', () => {
  const morph = new Morph();
  aim(morph, PRESETS[0].legs);
  morph.step(Infinity);
  aim(morph, [{ ...PRESETS[0].legs[0], strike: 110 }]);
  morph.step(1 / 60);
  assert.equal(morph.slots.length, 1);
  assert.ok(morph.slots[0].strike > 100 && morph.slots[0].strike < 110);
});

test('the window holds still during a drag and refits on release', () => {
  const session = new Session({ legs: PRESETS.find((p) => p.id === 'iron-condor').legs });
  const before = session.frame;
  const nudged = session.trade.legs.map((leg, i) => (i === 2 ? { ...leg, strike: 104 } : leg));
  session.change({ legs: nudged }, { held: true });
  assert.equal(session.frame, before);
  session.release();
  assert.notDeepEqual(session.frame, before);
  session.change({ legs: nudged.map((leg) => ({ ...leg, quantity: 5 })) }, { held: true });
  assert.ok(session.frame.low < before.low * 4, 'an outgrown window opens up mid-drag');
});

test('the marker always stays on the hill', () => {
  const session = new Session({ legs: PRESETS[0].legs });
  session.place({ spot: 1e6, day: -5 });
  assert.deepEqual(session.marker, { spot: 100 + session.frame.half, day: 0 });
  session.place({ day: 30 });
  session.change({ legs: [{ ...PRESETS[0].legs[0], days: 10 }] });
  assert.equal(session.marker.day, 10);
});
