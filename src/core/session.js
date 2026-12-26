// The one place that knows the current trade, its colors and where the marker
// stands. Views read from it and listen for changes.

import { frameFor } from './frame.js';
import { clamp, open, SPOT } from './trade.js';

/** The market a trade starts in, unless the address says otherwise. */
export const MARKET = { vol: 25, jump: 0, rate: 4, dividend: 0 };

export class Session {
  constructor({ legs, color = 'profit', ...market }) {
    this.listeners = new Set();
    this.color = color;
    this.marker = { spot: SPOT, day: 0 };
    this.frame = null;
    this.setTrade({ legs, ...MARKET, ...market });
  }

  setTrade(trade, held = false) {
    this.trade = trade;
    this.position = open(trade);
    this.frame = frameFor(this.position, held ? this.frame : null);
    this.marker = this.inside(this.marker);
  }

  inside({ spot, day }) {
    const { half } = this.frame;
    return {
      spot: clamp(spot, { min: SPOT - half, max: SPOT + half }),
      day: clamp(day, { min: 0, max: this.position.span }),
    };
  }

  /** Change part of the trade. `held` means a control is still being dragged. */
  change(patch, { held = false } = {}) {
    this.setTrade({ ...this.trade, ...patch }, held);
    this.tell('trade');
  }

  /** The control was let go: fit the window to the trade again. */
  release() {
    this.setTrade(this.trade);
    this.tell('trade');
  }

  place(marker, by = 'hand') {
    this.marker = this.inside({ ...this.marker, ...marker });
    this.tell('marker', by);
  }

  paint(color) {
    this.color = color;
    this.tell('color');
  }

  /** `listener(what, by)`: what is 'trade', 'marker' or 'color'; by is who moved the marker. */
  subscribe(listener) {
    this.listeners.add(listener);
  }

  tell(what, by) {
    for (const listener of this.listeners) listener(what, by);
  }
}
