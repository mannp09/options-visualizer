// Ready-made trades, and how to recognize them after their strikes have moved.

const leg = (side, kind, strike, days = 30, quantity = 1) => ({ side, kind, strike, quantity, days });
const BUY = 1;
const SELL = -1;

/** `opposite` is the name once every buy becomes a sell. */
export const PRESETS = [
  {
    id: 'long-call', tab: 'Long Call', name: 'Long Call', opposite: 'Short Call',
    legs: [leg(BUY, 'call', 100)],
  },
  {
    id: 'long-put', tab: 'Long Put', name: 'Long Put', opposite: 'Short Put',
    legs: [leg(BUY, 'put', 100)],
  },
  {
    id: 'covered-call', tab: 'Covered Call', name: 'Covered Call', opposite: 'Reverse Covered Call',
    legs: [leg(BUY, 'shares', 100), leg(SELL, 'call', 105)],
  },
  {
    id: 'call-spread', tab: 'Call Spread', name: 'Bull Call Spread', opposite: 'Bear Call Spread',
    legs: [leg(BUY, 'call', 98), leg(SELL, 'call', 106)],
  },
  {
    id: 'put-spread', tab: 'Put Spread', name: 'Bear Put Spread', opposite: 'Bull Put Spread',
    legs: [leg(SELL, 'put', 94), leg(BUY, 'put', 102)],
  },
  {
    id: 'straddle', tab: 'Straddle', name: 'Long Straddle', opposite: 'Short Straddle',
    legs: [leg(BUY, 'put', 100), leg(BUY, 'call', 100)],
  },
  {
    id: 'strangle', tab: 'Strangle', name: 'Long Strangle', opposite: 'Short Strangle',
    legs: [leg(BUY, 'put', 95), leg(BUY, 'call', 105)],
  },
  {
    id: 'iron-condor', tab: 'Iron Condor', name: 'Iron Condor', opposite: 'Reverse Iron Condor',
    legs: [leg(BUY, 'put', 90), leg(SELL, 'put', 95), leg(SELL, 'call', 105), leg(BUY, 'call', 110)],
  },
  {
    id: 'butterfly', tab: 'Butterfly', name: 'Long Butterfly', opposite: 'Short Butterfly',
    legs: [leg(BUY, 'call', 92), leg(SELL, 'call', 100, 30, 2), leg(BUY, 'call', 108)],
  },
  {
    id: 'calendar', tab: 'Calendar', name: 'Long Calendar', opposite: 'Short Calendar',
    legs: [leg(SELL, 'call', 100), leg(BUY, 'call', 100, 60)],
  },
];

const inOrder = (legs) => [...legs].sort((a, b) =>
  (a.kind === 'shares') - (b.kind === 'shares') || a.strike - b.strike || a.days - b.days || a.kind.localeCompare(b.kind));

const compare = (a, b) => Math.sign(b - a);

/** Same legs, same order of strikes and expirations. The distances are free. */
function sameShape(legs, pattern, side) {
  if (legs.length !== pattern.length) return false;
  const mine = inOrder(legs);
  const theirs = inOrder(pattern);
  const scale = mine[0].quantity / theirs[0].quantity;
  return mine.every((leg, i) => {
    const other = theirs[i];
    if (leg.kind !== other.kind || leg.side !== side * other.side || leg.quantity !== scale * other.quantity) return false;
    const next = i + 1;
    if (next === mine.length || mine[next].kind === 'shares') return true;
    return compare(leg.strike, mine[next].strike) === compare(other.strike, theirs[next].strike)
      && compare(leg.days, mine[next].days) === compare(other.days, theirs[next].days);
  });
}

/** Which preset a trade is, if any: { id, name }. */
export function recognize(legs) {
  for (const preset of PRESETS) {
    if (sameShape(legs, preset.legs, 1)) return { id: preset.id, name: preset.name };
    if (sameShape(legs, preset.legs, -1)) return { id: preset.id, name: preset.opposite };
  }
  return { id: null, name: 'Custom Trade' };
}
