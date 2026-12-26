// Where prices, days and dollars sit in the 3D room, and the same map for shaders.
//
// The shaders price every leg themselves, for every vertex and every pixel. That
// is why the contour lines stay sharp at any zoom, and why a drag costs nothing
// but a few numbers sent to the graphics card.

import { SLOTS } from '../core/morph.js';
import { SPOT } from '../core/trade.js';

export const WIDTH = 10; // stock price, left to right
export const DEPTH = 6.6; // today at the back, expiration at the front
export const HEIGHT = 2.9; // from the lowest profit shown to the highest
export const PLINTH = 0.6; // solid ground under the lowest point
export const FRONT = DEPTH / 2;

const KINDS = { call: 1, put: -1, shares: 0 };

/** Numbers every shader in the scene shares. One object, so one update moves everything. */
export function worldUniforms() {
  return {
    uCount: { value: 0 },
    uLegs: { value: new Float32Array(SLOTS * 4) },
    uPaid: { value: 0 },
    uVol: { value: 0.25 },
    uRate: { value: 0 },
    uDividend: { value: 0 },
    uSpan: { value: 30 },
    uHalf: { value: 20 },
    uLow: { value: -1 },
    uScale: { value: 1 },
  };
}

export function syncWorld(uniforms, morph) {
  const { now, slots } = morph;
  slots.forEach((slot, i) => uniforms.uLegs.value.set([KINDS[slot.kind], slot.strike, slot.days, slot.weight], i * 4));
  uniforms.uCount.value = slots.length;
  uniforms.uPaid.value = morph.paid;
  uniforms.uVol.value = now.vol;
  uniforms.uRate.value = now.rate;
  uniforms.uDividend.value = now.dividend;
  uniforms.uSpan.value = now.span;
  uniforms.uHalf.value = now.half;
  uniforms.uLow.value = now.low;
  uniforms.uScale.value = HEIGHT / (now.high - now.low);
}

export const xOf = (now, spot) => ((spot - SPOT) / now.half) * (WIDTH / 2);
export const zOf = (now, day) => (day / now.span - 0.5) * DEPTH;
export const yOf = (now, profit) => PLINTH + ((profit - now.low) * HEIGHT) / (now.high - now.low);
export const spotOf = (now, x) => SPOT + (x / (WIDTH / 2)) * now.half;
export const dayOf = (now, z) => (z / DEPTH + 0.5) * now.span;

/** A number written so GLSL reads it as a float. */
export const float = (value) => value.toFixed(4);

/** Black-Scholes in GLSL, plus the map from (stock price, day) to a point in the room. */
export const WORLD_GLSL = /* glsl */ `
uniform int uCount;
uniform vec4 uLegs[${SLOTS}]; // kind, strike, days, dollars per dollar
uniform float uPaid, uVol, uRate, uDividend, uSpan, uHalf, uLow, uScale;

float bell(float x) { return 0.3989422804 * exp(-0.5 * x * x); }

// Abramowitz and Stegun 26.2.17: right to 7 decimals, all a 32-bit float can hold.
float cumulative(float x) {
  float t = 1.0 / (1.0 + 0.2316419 * abs(x));
  float tail = bell(x) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0.0 ? 1.0 - tail : tail;
}

struct Book { float profit, delta, gamma, theta, vega; };

Book bookAt(float spot, float day) {
  Book sum = Book(-uPaid, 0.0, 0.0, 0.0, 0.0);
  for (int i = 0; i < ${SLOTS}; i++) {
    if (i >= uCount) break;
    vec4 leg = uLegs[i];
    if (leg.x == 0.0) {
      sum.profit += leg.w * spot;
      sum.delta += leg.w;
      continue;
    }
    float years = max((leg.z - day) / 365.0, 1e-6);
    float root = sqrt(years);
    float spread = uVol * root;
    float stock = spot * exp(-uDividend * years);
    float cash = leg.y * exp(-uRate * years);
    float d1 = log(stock / cash) / spread + 0.5 * spread;
    float above = cumulative(leg.x * d1);
    float below = cumulative(leg.x * (d1 - spread));
    float density = stock * bell(d1);
    sum.profit += leg.w * leg.x * (stock * above - cash * below);
    sum.delta += leg.w * leg.x * stock * above / spot;
    sum.gamma += leg.w * density / (spot * spot * spread);
    sum.theta += leg.w * (-0.5 * density * uVol / root + leg.x * (uDividend * stock * above - uRate * cash * below)) / 365.0;
    sum.vega += leg.w * density * root / 100.0;
  }
  return sum;
}

float heightOf(float profit) { return max(${float(PLINTH)} + (profit - uLow) * uScale, 0.12); }

vec3 place(float spot, float day) {
  return vec3(
    (spot - ${float(SPOT)}) / uHalf * ${float(WIDTH / 2)},
    heightOf(bookAt(spot, day).profit),
    (day / uSpan - 0.5) * ${float(DEPTH)});
}
`;
