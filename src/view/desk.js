// The card beside the hill: what the trade can do, the market it lives in and
// the legs it is made of.

import { recognize } from '../content/presets.js';
import { breakevens, chanceOfProfit, extremes } from '../core/outcome.js';
import { clamp, isLastOption, LIMITS, SPOT, spanOf, flipped, tidied, withSpan } from '../core/trade.js';
import { choices, el, fill } from './dom.js';
import { dollars, limit, percent, stock, tone } from './format.js';

const points = (value) => `${value > 0 ? '+' : value < 0 ? '\u2212' : ''}${Math.abs(value)} Points`;

const SLIDERS = [
  { key: 'span', label: 'Days to Expiration', show: (v) => `${v} Days` },
  { key: 'vol', label: 'Volatility', show: (v) => `${v}%` },
  { key: 'jump', label: 'Volatility Jump After Opening', show: points },
  { key: 'rate', label: 'Interest Rate', show: (v) => `${v}%`, step: 0.25 },
  { key: 'dividend', label: 'Dividend Yield', show: (v) => `${v}%`, step: 0.25 },
];

export class Desk {
  constructor({ name, cost, stats, tabs, market, legs }, session) {
    Object.assign(this, { name, cost, stats, market, legs, session });
    this.rows = [];
    const open = (which) => {
      market.hidden = which !== 'market';
      legs.hidden = which !== 'legs';
      mark(which);
    };
    const mark = choices(tabs, [['market', 'Market'], ['legs', 'Legs']], open);
    this.openLegs = () => open('legs');
    this.buildStats();
    this.buildMarket();
    this.buildLegs();
    open('market');
    session.subscribe((what) => what === 'trade' && this.draw());
    this.draw();
  }

  buildStats() {
    this.figures = Object.fromEntries(['Max Profit', 'Max Loss', 'Breakeven', 'Chance of Profit'].map((label) => {
      const value = el('dd');
      this.stats.append(el('div', {}, el('dt', {}, label), value));
      return [label, value];
    }));
  }

  buildMarket() {
    this.market.className = 'market';
    this.sliders = SLIDERS.map(({ key, label, show, step = 1 }) => {
      const input = el('input', { type: 'range', min: LIMITS[key].min, max: LIMITS[key].max, step });
      const output = el('output');
      this.market.append(el('label', { class: 'slider' }, el('span', {}, label), output, input));
      const { session } = this;
      input.addEventListener('input', () => {
        const value = Number(input.value);
        session.change(key === 'span' ? { legs: withSpan(session.trade.legs, value) } : { [key]: value }, { held: true });
      });
      input.addEventListener('change', () => session.release());
      return { key, input, output, show };
    });
  }

  buildLegs() {
    const { session } = this;
    const names = el('div', { class: 'leg-row names', 'aria-hidden': 'true' });
    for (const text of ['', '', 'Strike', 'Qty', 'Days', '']) names.append(el('span', {}, text));
    this.list = el('div');
    this.add = el('button', { type: 'button', class: 'pill' }, 'Add Leg');
    this.add.addEventListener('click', () => {
      const { legs } = session.trade;
      session.change({ legs: [...legs, { side: 1, kind: 'call', strike: SPOT, quantity: 1, days: spanOf(legs) }] });
    });
    const flip = el('button', { type: 'button', class: 'pill' }, 'Flip Buy and Sell');
    flip.addEventListener('click', () => session.change({ legs: flipped(session.trade.legs) }));
    this.legs.append(names, this.list, el('div', { class: 'leg-actions' }, this.add, flip));
  }

  makeRow(index) {
    const { session } = this;
    const edit = (patch) => {
      const legs = session.trade.legs.map((leg, i) => (i === index ? { ...leg, ...patch } : leg));
      session.change({ legs: tidied(legs) });
    };
    const side = el('button', { type: 'button' });
    side.addEventListener('click', () => edit({ side: -session.trade.legs[index].side }));
    const kind = el('select', { 'aria-label': `Leg ${index + 1} type` });
    for (const [value, text] of [['call', 'Call'], ['put', 'Put'], ['shares', 'Shares']]) kind.append(el('option', { value }, text));
    kind.addEventListener('change', () => edit({ kind: kind.value }));
    const number = (key, label) => {
      const input = el('input', { type: 'number', inputmode: 'numeric', step: 1, min: LIMITS[key].min, max: LIMITS[key].max, 'aria-label': `Leg ${index + 1} ${label}` });
      input.addEventListener('change', () => {
        const value = Math.round(Number(input.value));
        if (input.value !== '' && Number.isFinite(value)) edit({ [key]: clamp(value, LIMITS[key]) });
        this.draw(); // puts the accepted number back in the box
      });
      return input;
    };
    const strike = number('strike', 'strike');
    const quantity = number('quantity', 'quantity');
    const days = number('days', 'days to expiration');
    const remove = el('button', { type: 'button', class: 'remove', 'aria-label': `Remove leg ${index + 1}` }, '\u00d7');
    remove.addEventListener('click', () => {
      session.change({ legs: tidied(session.trade.legs.filter((_, i) => i !== index)) });
      this.add.focus();
    });
    const node = el('div', { class: 'leg-row' }, side, kind, strike, quantity, days, remove);
    this.list.append(node);
    return { node, side, kind, strike, quantity, days, remove };
  }

  draw() {
    const { trade, position } = this.session;
    const { gain, loss } = extremes(position);
    const crossings = breakevens(position).map(stock);
    this.name.textContent = recognize(trade.legs).name;
    this.cost.textContent = `${position.premium < 0 ? 'Collects' : 'Costs'} ${dollars(Math.abs(position.premium))}`;
    const put = (label, text, className = '') => {
      this.figures[label].textContent = text;
      this.figures[label].className = className;
    };
    put('Max Profit', limit(gain), tone(gain));
    put('Max Loss', limit(loss), tone(loss));
    put('Breakeven', crossings.length > 2 ? `${crossings.length} Prices` : crossings.join(', ') || 'None');
    put('Chance of Profit', percent(chanceOfProfit(position), 1));

    const values = { ...trade, span: position.span };
    for (const { key, input, output, show } of this.sliders) {
      input.value = values[key];
      output.textContent = show(values[key]);
      input.setAttribute('aria-valuetext', show(values[key]));
      fill(input);
    }

    while (this.rows.length > trade.legs.length) this.rows.pop().node.remove();
    while (this.rows.length < trade.legs.length) this.rows.push(this.makeRow(this.rows.length));
    this.add.disabled = trade.legs.length >= LIMITS.legs;
    trade.legs.forEach((leg, i) => {
      const row = this.rows[i];
      const last = isLastOption(trade.legs, i);
      const shares = leg.kind === 'shares';
      row.side.textContent = leg.side > 0 ? 'Buy' : 'Sell';
      row.side.setAttribute('aria-label', `Leg ${i + 1}: ${leg.side > 0 ? 'buy' : 'sell'}. Switch side.`);
      row.kind.value = leg.kind;
      row.kind.lastChild.disabled = last;
      row.remove.disabled = last;
      row.strike.disabled = row.days.disabled = shares;
      row.strike.value = shares ? '' : leg.strike;
      row.days.value = shares ? '' : leg.days;
      row.quantity.value = leg.quantity;
    });
  }
}
