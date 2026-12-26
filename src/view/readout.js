// The numbers at the marker, and the key to the colors of the hill.

import { COLOR_NOTES } from '../content/colors.js';
import { greekPeaks } from '../core/frame.js';
import { el } from './dom.js';
import { dayName, precise, signed, stock, tone } from './format.js';

/** Returns a function that writes the current values. */
export function readout(host, session) {
  const cells = ['Stock', 'Day', 'Profit', 'Delta', 'Gamma', 'Theta', 'Vega'].map((label) => {
    const value = el('dd');
    host.append(el('div', {}, el('dt', {}, label), value));
    return value;
  });
  return () => {
    const { position, marker: { spot, day } } = session;
    const profit = position.profit(spot, day);
    const { delta, gamma, theta, vega } = position.greeks(spot, day);
    const texts = [stock(spot), dayName(day, position.span), signed(profit), precise(delta), precise(gamma), precise(theta), precise(vega)];
    cells.forEach((cell, i) => {
      cell.textContent = texts[i];
    });
    cells[2].className = tone(profit);
  };
}

/** Returns a function that redraws the color scale. */
export function legend(scale, note, session) {
  const [low, ramp, high] = [el('span'), el('i'), el('span')];
  scale.append(low, ramp, high);
  return () => {
    const { color, frame, position } = session;
    const greek = color !== 'profit';
    const peak = greek ? greekPeaks(position, frame.half)[color] : 0;
    ramp.className = greek ? 'greek' : 'profit';
    low.textContent = greek ? precise(-peak) : signed(frame.low);
    high.textContent = greek ? precise(peak) : signed(frame.high);
    note.textContent = COLOR_NOTES[color].note;
  };
}
