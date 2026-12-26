// The trade as a short address, and back. Anything that does not parse is
// dropped, so a broken or hostile link can only ever produce a valid trade.

import { clamp, LIMITS } from './trade.js';

const KINDS = { c: 'call', p: 'put', s: 'shares' };
const LETTERS = { call: 'c', put: 'p', shares: 's' };
const LEG = /^([bs])(\d{1,2})([cps])(\d{1,3})x(\d{1,3})$/;
const COLORS = ['profit', 'delta', 'gamma', 'theta', 'vega'];

const within = (value, { min, max }) => value >= min && value <= max;

function readLeg(text) {
  const match = LEG.exec(text);
  if (!match) return null;
  const leg = {
    side: match[1] === 'b' ? 1 : -1,
    quantity: Number(match[2]),
    kind: KINDS[match[3]],
    strike: Number(match[4]),
    days: Number(match[5]),
  };
  const valid = within(leg.quantity, LIMITS.quantity) && within(leg.strike, LIMITS.strike) && within(leg.days, LIMITS.days);
  return valid ? leg : null;
}

function readLegs(text) {
  const legs = text.split('.').slice(0, LIMITS.legs + 1).map(readLeg);
  const spans = legs.filter((leg) => leg && leg.kind !== 'shares').map((leg) => leg.days);
  const usable = legs.length <= LIMITS.legs && !legs.includes(null) && spans.length && within(Math.min(...spans), LIMITS.span);
  return usable ? legs : null;
}

/** Read an address hash. Returns only the parts that made sense. */
export function parseHash(hash) {
  const fields = new URLSearchParams(String(hash).replace(/^#/, ''));
  const found = {};
  const legs = readLegs(fields.get('legs') ?? '');
  if (!legs) return found;
  found.legs = legs;
  for (const key of ['vol', 'jump', 'rate', 'dividend']) {
    const text = fields.get(key);
    if (text && /^-?\d{1,3}(\.\d{1,2})?$/.test(text)) found[key] = clamp(Number(text), LIMITS[key]);
  }
  if (COLORS.includes(fields.get('color'))) found.color = fields.get('color');
  return found;
}

export function toHash({ legs, vol, jump, rate, dividend, color }) {
  const trade = legs
    .map((leg) => `${leg.side > 0 ? 'b' : 's'}${leg.quantity}${LETTERS[leg.kind]}${leg.strike}x${leg.days}`)
    .join('.');
  return `#legs=${trade}&vol=${vol}&jump=${jump}&rate=${rate}&dividend=${dividend}&color=${color}`;
}
