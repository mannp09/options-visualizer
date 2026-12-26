// The things you can grab in the scene: one grip per strike along the front edge,
// and the marker on the hill. They are real controls, so a keyboard works too.

import { Vector3 } from '../../vendor/three/three.module.min.js';
import { COLOR_NOTES } from '../content/colors.js';
import { spread } from '../core/spread.js';
import { clamp, LIMITS, SPOT } from '../core/trade.js';
import { draggable, el, svg } from './dom.js';
import { dayName, precise, signed, stock } from './format.js';
import { PRICE_ROW } from './labels.js';
import { FRONT, xOf } from './world.js';

const GRIP = { width: 58, height: 44, drop: 22, space: 4 };
const KINDS = { call: 'Call', put: 'Put' };

/** A few letters for what sits at one strike. */
function describe(legs) {
  const [first, second] = legs;
  const verb = first.side > 0 ? 'Buy' : 'Sell';
  if (legs.length === 1) {
    return first.quantity > 1 ? `${verb} ${first.quantity} ${KINDS[first.kind]}s` : `${verb} ${KINDS[first.kind]}`;
  }
  const pair = legs.length === 2 && first.side === second.side && first.kind !== second.kind;
  return pair ? `${verb} Both` : `${legs.length} Legs`;
}

export class Grips {
  constructor(overlay, stage, session) {
    this.stage = stage;
    this.session = session;
    this.overlay = overlay;
    this.lines = svg('svg', { 'aria-hidden': 'true' });
    overlay.append(this.lines);
    this.grips = [];
    this.held = null;
    this.marker = this.makeMarker();
    this.rebuild();
  }

  /** Legs that share a strike share a grip. */
  rebuild() {
    if (this.held) return;
    const strikes = new Map();
    this.session.trade.legs.forEach((leg, index) => {
      if (leg.kind === 'shares') return;
      strikes.set(leg.strike, [...(strikes.get(leg.strike) ?? []), index]);
    });
    const wanted = [...strikes].sort(([a], [b]) => a - b);
    while (this.grips.length > wanted.length) {
      const { node, line } = this.grips.pop();
      node.remove();
      line.remove();
    }
    while (this.grips.length < wanted.length) this.grips.push(this.makeGrip());
    wanted.forEach(([strike, indexes], i) => Object.assign(this.grips[i], { strike, indexes }));
    this.write();
  }

  write() {
    const { legs } = this.session.trade;
    this.grips.forEach((grip, i) => {
      const words = describe(grip.indexes.map((index) => legs[index]));
      grip.number.textContent = grip.strike;
      grip.words.textContent = words;
      const { min, max } = this.room(i);
      const set = (name, value) => grip.node.setAttribute(name, value);
      set('aria-label', `Strike: ${words}`);
      set('aria-valuemin', min);
      set('aria-valuemax', max);
      set('aria-valuenow', grip.strike);
      set('aria-valuetext', `$${grip.strike}`);
    });
  }

  /** A grip stays between its neighbors, so the trade keeps its shape. */
  room(i) {
    const { half } = this.session.frame;
    return {
      min: this.grips[i - 1] ? this.grips[i - 1].strike + 1 : Math.max(LIMITS.strike.min, SPOT - half + 1),
      max: this.grips[i + 1] ? this.grips[i + 1].strike - 1 : Math.min(LIMITS.strike.max, SPOT + half - 1),
    };
  }

  makeGrip() {
    const number = el('b');
    const words = el('span');
    const node = el('button', { type: 'button', class: 'grip', role: 'slider', 'aria-orientation': 'horizontal' }, number, words);
    const line = svg('line');
    this.lines.append(line);
    this.overlay.append(node);
    const grip = { node, number, words, line, strike: SPOT, indexes: [] };
    let offset = 0;
    draggable(node, {
      start: (event) => {
        offset = this.stage.frontSpot(event.clientX) - grip.strike;
        this.held = grip;
        node.classList.add('held');
        this.stage.hold(grip.strike);
      },
      move: (event) => this.pull(grip, this.stage.frontSpot(event.clientX) - offset, true),
      end: () => {
        this.held = null;
        node.classList.remove('held');
        this.stage.hold(null);
        this.session.release();
      },
    });
    node.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[event.key];
      if (!step) return;
      event.preventDefault();
      this.pull(grip, grip.strike + step, false);
    });
    return grip;
  }

  pull(grip, target, held) {
    const strike = clamp(Math.round(target), this.room(this.grips.indexOf(grip)));
    if (strike === grip.strike) return;
    grip.strike = strike;
    const legs = this.session.trade.legs.map((leg, i) => (grip.indexes.includes(i) ? { ...leg, strike } : leg));
    if (held) this.stage.hold(strike);
    this.session.change({ legs }, { held });
    this.write();
  }

  makeMarker() {
    const value = el('output');
    const node = el('button', { type: 'button', class: 'you', role: 'slider', 'aria-label': 'Marker on the hill. Left and right change the stock price, up and down change the day.', 'aria-valuemin': 0 }, value);
    this.overlay.append(node);
    let offset = { x: 0, y: 0 };
    draggable(node, {
      start: (event) => {
        const at = this.stage.project(this.stage.marker.position);
        const box = this.stage.canvas.getBoundingClientRect();
        offset = { x: event.clientX - box.left - at.x, y: event.clientY - box.top - at.y };
        node.classList.add('held');
      },
      move: (event) => {
        const spot = this.stage.under({ clientX: event.clientX - offset.x, clientY: event.clientY - offset.y }, true);
        this.session.place({ spot: Math.round(spot.spot * 4) / 4, day: Math.round(spot.day) });
      },
      end: () => node.classList.remove('held'),
    });
    node.addEventListener('keydown', (event) => {
      const [spot, day] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key] ?? [];
      if (spot === undefined) return;
      event.preventDefault();
      const { marker } = this.session;
      this.session.place({ spot: Math.round(marker.spot + spot), day: Math.round(marker.day + day) });
    });
    return { node, value };
  }

  /** Put everything where it belongs on screen. Returns the boxes that are now taken. */
  draw(stage) {
    const { now } = stage.morph;
    const { width, height } = stage.view.size;
    const taken = [];
    const feet = this.grips.map((grip) => {
      // While a grip is held the pin follows the eased hill, not the raw number.
      const index = grip.indexes[0];
      const alive = stage.morph.slots.filter((slot) => slot.goal.weight !== 0);
      const spot = alive[index]?.strike ?? grip.strike;
      return { base: stage.project(new Vector3(xOf(now, spot), 0, FRONT)), row: stage.project(new Vector3(xOf(now, spot), 0, PRICE_ROW)) };
    });
    const centers = spread(feet.map((foot) => foot.row.x), GRIP.width + GRIP.space);
    const spill = Math.max(0, (centers.at(-1) ?? 0) + GRIP.width / 2 - width) - Math.max(0, GRIP.width / 2 - (centers[0] ?? width));
    this.grips.forEach((grip, i) => {
      const x = centers[i] - spill;
      const y = Math.min(feet[i].row.y + GRIP.drop, height - GRIP.height);
      grip.node.style.transform = `translate(${(x - GRIP.width / 2).toFixed(1)}px, ${y.toFixed(1)}px)`;
      const set = (name, value) => grip.line.setAttribute(name, value.toFixed(1));
      set('x1', feet[i].base.x);
      set('y1', feet[i].base.y);
      set('x2', x);
      set('y2', y);
      // The grip already says the price, so keep axis labels off its line.
      taken.push({ l: feet[i].row.x - 4, r: feet[i].row.x + 4, t: feet[i].base.y, b: y });
      taken.push({ l: x - GRIP.width / 2, r: x + GRIP.width / 2, t: y, b: y + GRIP.height });
    });

    const { spot, day } = this.session.marker;
    const profit = this.session.position.profit(spot, day);
    const { color } = this.session;
    const at = stage.project(stage.marker.position);
    const { node, value } = this.marker;
    node.style.transform = `translate(${(at.x - 24).toFixed(1)}px, ${(at.y - 24).toFixed(1)}px)`;
    value.textContent = color === 'profit' ? signed(profit) : `${COLOR_NOTES[color].label} ${precise(this.session.position.greeks(spot, day)[color])}`;
    node.setAttribute('aria-valuemax', this.session.position.span);
    node.setAttribute('aria-valuenow', Math.floor(day));
    node.setAttribute('aria-valuetext', `Stock ${stock(spot)}, ${dayName(day, this.session.position.span)}, profit ${signed(profit)}`);
    taken.push({ l: at.x - 36, r: at.x + 36, t: at.y - 46, b: at.y + 14 });
    return taken;
  }
}
