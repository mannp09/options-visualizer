// Axis words that float over the canvas, face the viewer and never overlap.

import { Vector3 } from '../../vendor/three/three.module.min.js';
import { dayTicks, roundStep, ticks } from '../core/frame.js';
import { SPOT } from '../core/trade.js';
import { dayName, dollars, signed } from './format.js';
import { el } from './dom.js';
import { FRONT, WIDTH, xOf, yOf, zOf } from './world.js';

/** How far in front of the wall the stock price labels lie. */
export const PRICE_ROW = FRONT + 0.55;
const SIDE = WIDTH / 2 + 0.05;
const GAP = 6; // least space between two labels, in pixels
const AWAY = 10; // space between a side label and the hill, in pixels
const AWAY_ABOVE = 0.06; // from above high ground leans outward, so a share of the width

export class Labels {
  constructor(overlay) {
    this.overlay = overlay;
    this.pool = [];
  }

  /** What to write, most important first: { text, point, align, nudge, drop, strong }. */
  wanted(stage) {
    const { morph, view, session } = stage;
    const { now } = morph;
    const { turn, tilt } = view.now;
    const { span } = session.position;
    const near = turn >= 0 ? 1 : -1; // the side wall that faces the camera
    const list = [];

    const priceStep = roundStep(now.half * 2, view.size.width < 480 ? 4 : 8);
    const prices = ticks(SPOT - now.half, SPOT + now.half, priceStep);
    prices.sort((a, b) => Math.abs(a - SPOT) - Math.abs(b - SPOT));
    const price = (spot) => ({ text: dollars(spot), point: new Vector3(xOf(now, spot), 0, PRICE_ROW), align: 0.5, drop: 8, strong: spot === SPOT });
    const profit = (value) => ({
      text: value ? signed(value) : '$0', point: new Vector3(-near * SIDE, yOf(now, value), FRONT), align: near > 0 ? 1 : 0, nudge: -near * AWAY, strong: !value,
    });
    const day = (value, text = dayName(value, span)) => ({
      text, point: new Vector3(near * SIDE, 0, zOf(now, value)), align: near > 0 ? 0 : 1, nudge: near * (tilt < 1.25 ? AWAY : view.size.width * AWAY_ABOVE), strong: value === 0 || value === span,
    });

    list.push(price(SPOT));
    if (tilt < 1.25) {
      const step = roundStep(now.high - now.low, 5);
      list.push(...ticks(now.low, now.high, step).sort((a, b) => Math.abs(a) - Math.abs(b)).map(profit));
    }
    if (tilt > 0.16) list.push(day(span), day(0), ...dayTicks(span).map((value) => day(value)));
    list.push(...prices.slice(1).map(price));
    return list;
  }

  /** `taken` holds the boxes of grips and the marker, which always win. */
  draw(stage, taken) {
    const { width } = stage.view.size;
    const boxes = [...taken];
    const wanted = this.wanted(stage);
    while (this.pool.length < wanted.length) {
      const node = el('span', { class: 'tick', 'aria-hidden': 'true' });
      this.overlay.append(node);
      this.pool.push({ node, text: '', width: 0 });
    }
    this.pool.forEach((label, i) => {
      const want = wanted[i];
      if (!want) {
        label.node.hidden = true;
        return;
      }
      label.node.hidden = false;
      if (label.text !== want.text || label.strong !== want.strong) {
        label.node.textContent = label.text = want.text;
        label.node.classList.toggle('strong', want.strong);
        label.strong = want.strong;
        label.width = label.node.offsetWidth;
      }
      const at = stage.project(want.point);
      const x = at.x - want.align * label.width + (want.nudge ?? 0);
      const y = at.y - 8 + (want.drop ?? 0);
      const box = { l: x - GAP, r: x + label.width + GAP, t: y, b: y + 16 };
      const clear = x >= -2 && x + label.width <= width + 2
        && boxes.every((other) => box.r <= other.l || box.l >= other.r || box.b <= other.t || box.t >= other.b);
      label.node.style.visibility = clear ? 'visible' : 'hidden';
      if (!clear) return;
      boxes.push(box);
      label.node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
  }
}
