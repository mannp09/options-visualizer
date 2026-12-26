// A small tool: from the price of an option back to the volatility inside it.

import { impliedVol } from '../core/blackscholes.js';
import { clamp, LIMITS, SPOT, YEAR } from '../core/trade.js';
import { el, fill } from './dom.js';
import { percent, stock } from './format.js';

const DAYS = 30;

export function solver(host, session) {
  const input = el('input', { type: 'range', min: 0.5, max: 11.5, step: 0.05, value: 3.02 });
  const price = el('output');
  const vol = el('b');
  const answer = el('p', { class: 'solved-vol', role: 'status' }, el('span', {}, 'Implied Volatility'), vol);
  const use = el('button', { type: 'button', class: 'pill' }, 'Use It on the Hill');
  host.append(el('label', { class: 'slider' }, el('span', {}, 'Price of the Call'), price, input), answer, use);

  let found = null;
  const solve = () => {
    const { rate, dividend } = session.trade;
    found = impliedVol(Number(input.value), {
      kind: 'call', spot: SPOT, strike: SPOT, years: DAYS / YEAR, rate: rate / 100, dividend: dividend / 100,
    });
    price.textContent = stock(Number(input.value));
    vol.textContent = found === null ? 'None' : percent(found, 1);
    use.disabled = found === null;
    fill(input);
  };
  input.addEventListener('input', solve);
  use.addEventListener('click', () => {
    session.change({ vol: clamp(Math.round(found * 100), LIMITS.vol) });
    document.getElementById('hill').scrollIntoView();
  });
  session.subscribe((what) => what === 'trade' && solve());
  solve();
}
