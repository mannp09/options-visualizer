// The landscape as drawn: always easing toward the landscape as asked for.
//
// Profit is a sum over legs, so one trade can melt into another by fading the
// weights of the old legs out while the new ones fade in. When only strikes,
// days or the market change, the same legs simply slide.

import { price } from './blackscholes.js';
import { SPOT, weightOf, YEAR } from './trade.js';

/** Most legs that can be drawn at once, counting the ones still fading out. */
export const SLOTS = 24;

const SLIDE = 0.075; // seconds to cover 63% of the way
const FADE = 0.17;
const MARKET = ['entryVol', 'vol', 'rate', 'dividend', 'span'];
const WINDOW = ['half', 'low', 'high'];

const shapeOf = (legs) => legs.map((leg) => `${leg.kind}${weightOf(leg)}`).join();

export class Morph {
  constructor() {
    this.slots = [];
    this.now = null;
    this.goal = null;
    this.shape = '';
    this.settled = true;
  }

  /** Set the destination. `position` comes from open(), `frame` from frameFor(). */
  aim(position, entryVol, frame) {
    const { volNow: vol, rate, dividend, span } = position;
    this.goal = { entryVol, vol, rate, dividend, span, ...frame };
    this.now ??= { ...this.goal };
    const shape = shapeOf(position.legs);
    if (shape === this.shape) {
      const alive = this.slots.filter((slot) => slot.goal.weight !== 0);
      position.legs.forEach((leg, i) => Object.assign(alive[i].goal, { strike: leg.strike, days: leg.days }));
    } else {
      this.shape = shape;
      for (const slot of this.slots) slot.goal.weight = 0;
      this.slots = this.slots.slice(-(SLOTS - position.legs.length));
      for (const leg of position.legs) {
        const { strike, days, kind } = leg;
        this.slots.push({ kind, strike, days, weight: 0, goal: { strike, days, weight: weightOf(leg) } });
      }
    }
    this.settled = false;
  }

  /** Let `seconds` pass. Use Infinity to arrive at once. */
  step(seconds) {
    if (this.settled) return;
    const slide = 1 - Math.exp(-seconds / SLIDE);
    const fade = 1 - Math.exp(-seconds / FADE);
    let moving = false;
    const ease = (from, to, amount, close) => {
      if (Math.abs(to - from) <= close || amount === 1) return to;
      moving = true;
      return from + (to - from) * amount;
    };
    const { now, goal } = this;
    for (const key of MARKET) now[key] = ease(now[key], goal[key], slide, 1e-5);
    for (const key of WINDOW) now[key] = ease(now[key], goal[key], fade, 0.1);
    for (const slot of this.slots) {
      slot.strike = ease(slot.strike, slot.goal.strike, slide, 0.002);
      slot.days = ease(slot.days, slot.goal.days, slide, 0.002);
      slot.weight = ease(slot.weight, slot.goal.weight, fade, 0.05);
    }
    this.slots = this.slots.filter((slot) => slot.weight !== 0 || slot.goal.weight !== 0);
    this.settled = !moving;
  }

  value(slot, spot, day, vol) {
    if (slot.kind === 'shares') return spot;
    const { rate, dividend } = this.now;
    return price({ kind: slot.kind, strike: slot.strike, years: (slot.days - day) / YEAR, spot, rate, dividend, vol });
  }

  /** What the drawn position cost to open. */
  get paid() {
    return this.slots.reduce((sum, slot) => sum + slot.weight * this.value(slot, SPOT, 0, this.now.entryVol), 0);
  }

  profit(spot, day) {
    return this.slots.reduce((sum, slot) => sum + slot.weight * this.value(slot, spot, day, this.now.vol), -this.paid);
  }
}
