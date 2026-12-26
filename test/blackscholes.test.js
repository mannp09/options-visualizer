import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cumulative } from '../src/core/normal.js';
import { greeks, impliedVol, payoff, price } from '../src/core/blackscholes.js';

const near = (actual, expected, tolerance, note = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${note} got ${actual}, expected ${expected}`);

/** A spread of ordinary and awkward options. */
function* options() {
  for (const kind of ['call', 'put']) {
    for (const spot of [60, 92, 100, 108, 150]) {
      for (const strike of [80, 100, 120]) {
        for (const years of [3 / 365, 30 / 365, 1]) {
          for (const vol of [0.1, 0.25, 0.8]) {
            for (const [rate, dividend] of [[0, 0], [0.05, 0], [0.03, 0.06]]) {
              yield { kind, spot, strike, years, vol, rate, dividend };
            }
          }
        }
      }
    }
  }
}

test('the normal curve matches published values', () => {
  near(cumulative(0), 0.5, 1e-15);
  near(cumulative(1.96), 0.9750021048517795, 1e-14);
  near(cumulative(-1), 0.15865525393145707, 1e-15);
  near(cumulative(-8), 6.22096057427182e-16, 1e-23);
  assert.equal(cumulative(40), 1);
  assert.equal(cumulative(-40), 0);
});

test('prices match the worked examples in Hull', () => {
  // Options, Futures, and Other Derivatives: S 42, K 40, r 10%, vol 20%, six months.
  const stock = { spot: 42, strike: 40, years: 0.5, rate: 0.1, dividend: 0, vol: 0.2 };
  near(price({ ...stock, kind: 'call' }), 4.76, 0.005);
  near(price({ ...stock, kind: 'put' }), 0.81, 0.005);
  // The index option with a 3% yield: S 930, K 900, r 8%, vol 20%, two months.
  const index = { kind: 'call', spot: 930, strike: 900, years: 2 / 12, rate: 0.08, dividend: 0.03, vol: 0.2 };
  near(price(index), 51.83, 0.005);
});

test('Greeks match the worked example in Hull', () => {
  // S 49, K 50, r 5%, vol 20%, twenty weeks.
  const g = greeks({ kind: 'call', spot: 49, strike: 50, years: 20 / 52, rate: 0.05, dividend: 0, vol: 0.2 });
  near(g.delta, 0.522, 0.0005);
  near(g.gamma, 0.066, 0.0005);
  near(g.theta, -4.31, 0.005);
  near(g.vega, 12.1, 0.05);
});

test('put-call parity holds everywhere', () => {
  for (const o of options()) {
    if (o.kind === 'put') continue;
    const left = price(o) - price({ ...o, kind: 'put' });
    const right = o.spot * Math.exp(-o.dividend * o.years) - o.strike * Math.exp(-o.rate * o.years);
    near(left, right, 1e-10, JSON.stringify(o));
  }
});

test('Greeks agree with finite differences', () => {
  for (const o of options()) {
    const at = (change) => price({ ...o, ...change });
    const g = greeks(o);
    const note = JSON.stringify(o);
    const ds = 1e-3 * o.spot;
    near(g.delta, (at({ spot: o.spot + ds }) - at({ spot: o.spot - ds })) / (2 * ds), 2e-3, `delta ${note}`);
    const dg = o.spot * o.vol * Math.sqrt(o.years) * 0.01;
    near(g.gamma, (at({ spot: o.spot + dg }) - 2 * price(o) + at({ spot: o.spot - dg })) / dg ** 2, 1e-4 + 1e-3 * g.gamma, `gamma ${note}`);
    const dt = o.years * 1e-4;
    near(g.theta, (at({ years: o.years - dt }) - at({ years: o.years + dt })) / (2 * dt), 1e-3 * (1 + Math.abs(g.theta)), `theta ${note}`);
    near(g.vega, (at({ vol: o.vol + 1e-5 }) - at({ vol: o.vol - 1e-5 })) / 2e-5, 1e-3 * (1 + g.vega), `vega ${note}`);
  }
});

test('an option is worth its payoff at expiration, and approaches it smoothly', () => {
  for (const o of options()) {
    const end = payoff(o.kind, o.spot, o.strike);
    assert.equal(price({ ...o, years: 0 }), end);
    near(price({ ...o, years: 1e-9 }), end, 0.01, JSON.stringify(o));
  }
  assert.deepEqual(greeks({ kind: 'put', spot: 90, strike: 100, years: 0, rate: 0.04, dividend: 0, vol: 0.2 }), { delta: -1, gamma: 0, theta: 0, vega: 0 });
});

test('a worthless stock leaves the put worth its discounted strike', () => {
  const o = { spot: 0, strike: 100, years: 1, rate: 0.05, dividend: 0, vol: 0.3 };
  assert.equal(price({ ...o, kind: 'call' }), 0);
  near(price({ ...o, kind: 'put' }), 100 * Math.exp(-0.05), 1e-12);
});

test('implied volatility undoes pricing', () => {
  let solved = 0;
  for (const o of options()) {
    // With almost no vega the price carries no information about volatility.
    if (greeks(o).vega < 1e-3) continue;
    near(impliedVol(price(o), o), o.vol, 1e-6, JSON.stringify(o));
    solved++;
  }
  assert.ok(solved > 300);
});

test('implied volatility refuses prices no volatility can explain', () => {
  const o = { kind: 'call', spot: 100, strike: 90, years: 0.25, rate: 0.04, dividend: 0 };
  assert.equal(impliedVol(5, o), null); // below what exercising is worth
  assert.equal(impliedVol(101, o), null); // above the stock itself
  assert.equal(impliedVol(NaN, o), null);
  assert.equal(impliedVol(12, { ...o, years: 0 }), null);
});
