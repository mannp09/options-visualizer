import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestThetaDay, CHALLENGES, judge } from '../src/content/challenges.js';
import { open } from '../src/core/trade.js';

const leg = (side, kind, strike, days = 30, quantity = 1) => ({ side, kind, strike, quantity, days });
const find = (id) => CHALLENGES.find((c) => c.id === id);
const solve = (id, legs, marker = find(id).marker) => judge(find(id), { ...find(id).start, legs }, marker).solved;

test('no challenge is solved before it starts', () => {
  for (const challenge of CHALLENGES) assert.equal(judge(challenge, challenge.start, challenge.marker).solved, false, challenge.id);
});

test('following each hint solves each challenge', () => {
  assert.ok(solve('nothing', [leg(1, 'put', 90), leg(-1, 'put', 95), leg(-1, 'call', 105), leg(1, 'call', 110)]));
  const strangle = [leg(-1, 'put', 95), leg(-1, 'call', 105)];
  assert.ok(solve('jump', [...strangle, leg(1, 'put', 95, 60), leg(1, 'call', 105, 60)]));
  assert.ok(solve('cap', [leg(-1, 'put', 95), leg(1, 'put', 92)]));
  assert.ok(solve('theta', find('theta').start.legs, { spot: 100, day: bestThetaDay(open(find('theta').start), 100) }));
});

test('shortcuts do not work', () => {
  assert.equal(solve('nothing', [leg(-1, 'put', 100), leg(-1, 'call', 100)]), false, 'a naked straddle has no loss limit');
  assert.equal(solve('jump', [leg(1, 'put', 95), leg(1, 'call', 105)]), false, 'flipping survives the jump but bleeds');
  assert.equal(solve('cap', [leg(-1, 'put', 95), leg(1, 'put', 90)]), false, 'the floor is too low');
});

test('theta between the strikes peaks before the last day, and at a short strike it does not', () => {
  const position = open(find('theta').start);
  const middle = bestThetaDay(position, 100);
  assert.ok(middle > 10 && middle < 27, `day ${middle}`);
  assert.equal(bestThetaDay(position, 105), 29);
});

test('changing the market sliders cannot fake the volatility jump', () => {
  const { start, marker } = find('jump');
  assert.equal(judge(find('jump'), { ...start, vol: 5, jump: 0 }, marker).solved, false);
});
