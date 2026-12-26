// The hill cut two ways: across the stock price on one day, and through time at
// one stock price.

import { SPOT } from '../core/trade.js';
import { expectedMove, likelihood } from '../core/outcome.js';
import { dayTicks, roundStep, ticks } from '../core/frame.js';
import { draggable, el, svg } from './dom.js';
import { dayName, dollars, signed, stock } from './format.js';

const PAD = { left: 52, right: 14, top: 10, bottom: 26 };
const SAMPLES = 160;

const line = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** One chart card. Subclasses fill in what to draw. */
class Slice {
  constructor(host, title, keys, onDrag) {
    this.title = el('h3', {}, title);
    this.key = el('p', { class: 'key' });
    this.setKeys(keys);
    this.chart = svg('svg', { role: 'img' });
    this.note = el('p', { class: 'note' });
    host.append(el('article', { class: 'card slice' }, el('div', { class: 'slice-head' }, this.title, this.key), this.chart, this.note));
    this.parts = {};
    this.texts = [];
    this.size = { width: 0, height: 0 };
    new ResizeObserver(() => {
      this.size = { width: this.chart.clientWidth, height: this.chart.clientHeight };
      this.draw();
    }).observe(this.chart);
    const drag = (event) => onDrag((event.clientX - this.chart.getBoundingClientRect().left - PAD.left) / (this.size.width - PAD.left - PAD.right));
    draggable(this.chart, { start: drag, move: drag });
  }

  setKeys(keys) {
    const now = keys.join();
    if (this.keys === now) return;
    this.keys = now;
    this.key.replaceChildren(...keys.map(([className, text]) => el('span', { class: className }, text)));
  }

  /** Create a shape the first time it is named, then only update it. */
  shape(name, tag, attributes) {
    this.parts[name] ??= this.chart.appendChild(svg(tag, { class: name.replace(/\d+$/, '') }));
    for (const [key, value] of Object.entries(attributes)) this.parts[name].setAttribute(key, value);
  }

  scales(xLow, xHigh, yLow, yHigh) {
    const { width, height } = this.size;
    const room = (yHigh - yLow) * 0.06 || 1;
    const [bottom, top] = [yLow - room, yHigh + room];
    return {
      x: (v) => PAD.left + ((v - xLow) / (xHigh - xLow)) * (width - PAD.left - PAD.right),
      y: (v) => PAD.top + ((top - v) / (top - bottom)) * (height - PAD.top - PAD.bottom),
      floor: height - PAD.bottom,
      right: width - PAD.right,
    };
  }

  axes(s, yLow, yHigh, xLabels) {
    const yTicks = ticks(yLow, yHigh, roundStep(yHigh - yLow || 1, 4));
    const labels = [
      ...yTicks.map((v) => [PAD.left - 8, s.y(v) + 4, 'end', v ? signed(v, Math.abs(yHigh - yLow) < 4 ? 1 : 0) : '$0']),
      ...xLabels.map(([v, text, anchor = 'middle']) => [s.x(v), s.floor + 18, anchor, text]),
    ];
    this.shape('axis', 'path', { d: yTicks.map((v) => `M${PAD.left} ${s.y(v).toFixed(1)}H${s.right}`).join('') });
    this.shape('zero', 'path', { d: `M${PAD.left} ${s.y(0).toFixed(1)}H${s.right}` });
    while (this.texts.length < labels.length) this.texts.push(this.chart.appendChild(svg('text')));
    this.texts.forEach((node, i) => {
      const [x, y, anchor, text] = labels[i] ?? [0, 0, 'start', ''];
      node.setAttribute('x', x);
      node.setAttribute('y', y);
      node.setAttribute('text-anchor', anchor);
      node.textContent = text;
    });
  }

  /** The area between a curve and zero, split into gains and losses. */
  areas(points, s) {
    const zero = s.y(0);
    const side = (pick) => {
      const edge = points.map(([x, y]) => [x, pick(y, zero)]);
      return `${line(edge)}L${edge.at(-1)[0].toFixed(1)} ${zero.toFixed(1)}L${edge[0][0].toFixed(1)} ${zero.toFixed(1)}Z`;
    };
    this.shape('gain', 'path', { d: side(Math.min) });
    this.shape('pain', 'path', { d: side(Math.max) });
  }
}

export class PriceSlice extends Slice {
  constructor(host, session) {
    super(host, 'Across the Stock Price', [], (part) => {
      const { half } = session.frame;
      session.place({ spot: Math.round((SPOT - half + part * 2 * half) * 4) / 4 });
    });
    this.session = session;
  }

  draw() {
    if (!this.size.width) return;
    const { position, frame, marker } = this.session;
    const { half, low, high } = frame;
    const { spot, day } = marker;
    const s = this.scales(SPOT - half, SPOT + half, low, high);
    const curve = (at) => Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const price = SPOT + half * ((2 * i) / SAMPLES - 1);
      return [s.x(price), s.y(position.profit(price, at))];
    });
    const name = dayName(day, position.span);
    this.setKeys([['now', name], ...(day > 0 ? [['today', 'Today']] : []), ...(day < position.span ? [['end', 'Expiration']] : []), ['move', 'Expected Move']]);

    const [from, to] = expectedMove(position, Math.max(day, 0.01));
    const peak = likelihood(position, SPOT, Math.max(day, 1));
    const hump = Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const price = SPOT + half * ((2 * i) / SAMPLES - 1);
      return [s.x(price), s.floor - (likelihood(position, price, Math.max(day, 1)) / peak) * 54];
    });
    const now = curve(day);
    this.shape('band', 'rect', { x: s.x(Math.max(from, SPOT - half)), y: PAD.top, width: Math.max(1, s.x(Math.min(to, SPOT + half)) - s.x(Math.max(from, SPOT - half))), height: s.floor - PAD.top });
    this.shape('hump', 'path', { d: `${line(hump)}L${s.right} ${s.floor}L${PAD.left} ${s.floor}Z` });
    this.areas(now, s);
    this.axes(s, low, high, ticks(SPOT - half, SPOT + half, roundStep(half * 2, this.size.width < 420 ? 4 : 8)).map((v) => [v, dollars(v)]));
    const strikes = position.legs.filter((leg) => leg.kind !== 'shares').map((leg) => `M${s.x(leg.strike).toFixed(1)} ${PAD.top}V${s.floor}`);
    this.shape('strike', 'path', { d: strikes.join('') });
    this.shape('line-today', 'path', { d: day > 0 ? line(curve(0)) : '' });
    this.shape('line-end', 'path', { d: day < position.span ? line(curve(position.span)) : '' });
    this.shape('line-now', 'path', { d: line(now) });
    const profit = position.profit(spot, day);
    this.shape('here', 'path', { d: `M${s.x(spot).toFixed(1)} ${PAD.top}V${s.floor}` });
    this.shape('dot', 'circle', { cx: s.x(spot), cy: s.y(profit), r: 8 });
    this.note.textContent = day > 0
      ? `${name}: about 68% of paths are between ${stock(from)} and ${stock(to)}. At ${stock(spot)} the trade shows ${signed(profit)}.`
      : `Today the stock is at $100. At ${stock(spot)} right now the trade would show ${signed(profit)}.`;
    this.chart.setAttribute('aria-label', `Profit by stock price. ${this.note.textContent}`);
  }
}

export class TimeSlice extends Slice {
  constructor(host, session, player) {
    super(host, 'Through Time', [], (part) => {
      const { span } = session.position;
      player.scrub(Math.min(span, Math.max(0, Math.round(part * span))));
    });
    this.session = session;
    this.player = player;
  }

  draw() {
    if (!this.size.width) return;
    const { position, marker } = this.session;
    const { span } = position;
    const { walk } = this.player;
    const { spot, day } = marker;
    let curves;
    if (walk) {
      const upTo = Math.floor(walk.clock * (walk.prices.length - 1));
      const track = (list) => Array.from(list.subarray(0, upTo + 1), (v, i) => [(i / (walk.prices.length - 1)) * span, v]);
      curves = { now: track(walk.parts.profit), time: track(walk.parts.time), moves: track(walk.parts.moves) };
      curves.now.push([day, position.profit(spot, day)]);
    } else {
      // Points crowd toward expiration, where time decay is steepest.
      const days = Array.from({ length: SAMPLES + 1 }, (_, i) => span * (1 - (1 - i / SAMPLES) ** 2));
      curves = { now: days.map((d) => [d, position.profit(spot, d)]), time: [], moves: [] };
    }
    const values = walk ? [...walk.parts.profit, ...walk.parts.time, ...walk.parts.moves] : curves.now.map(([, v]) => v);
    let low = Math.min(0, ...values);
    let high = Math.max(0, ...values);
    if (high - low < 20) [low, high] = [low - 10, high + 10];
    const s = this.scales(0, span, low, high);
    const drawn = (points) => points.map(([d, v]) => [s.x(d), s.y(v)]);

    this.title.textContent = walk ? 'What Moved the Profit' : 'Through Time';
    this.setKeys(walk ? [['now', 'Profit'], ['time', 'Time'], ['moves', 'Price Moves']] : [['now', `Stock Stays at ${stock(spot)}`]]);
    this.areas(drawn(curves.now), s);
    const dayLabels = dayTicks(span).filter((d) => this.size.width > 420 || (d > span * 0.3 && d < span * 0.65));
    this.axes(s, low, high, [[0, 'Today', 'start'], ...dayLabels.map((d) => [d, `Day ${d}`]), [span, 'Expiration', 'end']]);
    this.shape('line-time', 'path', { d: line(drawn(curves.time)) });
    this.shape('line-moves', 'path', { d: line(drawn(curves.moves)) });
    this.shape('line-now', 'path', { d: line(drawn(curves.now)) });
    this.shape('here', 'path', { d: `M${s.x(day).toFixed(1)} ${PAD.top}V${s.floor}` });
    this.shape('dot', 'circle', { cx: s.x(day), cy: s.y(position.profit(spot, day)), r: 8 });

    const next = Math.min(day + 1, span);
    const change = position.profit(spot, next) - position.profit(spot, day);
    this.note.textContent = walk
      ? 'Every step lets time pass first, then moves the price. Time and price moves add up to the profit exactly.'
      : day < span
        ? `If the stock stays at ${stock(spot)}, the next day changes the profit by ${signed(change, 2)}.`
        : `At expiration time has done its work. The trade ends at ${signed(position.profit(spot, span))}.`;
    this.chart.setAttribute('aria-label', `${this.title.textContent}. ${this.note.textContent}`);
  }
}
