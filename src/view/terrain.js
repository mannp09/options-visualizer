// The hill: a solid block whose top is the profit surface and whose front wall is
// the payoff at expiration, cut open like a geological model.

import {
  BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshDepthMaterial, MeshStandardMaterial, RGBADepthPacking,
} from '../../vendor/three/three.module.min.js';
import { DEPTH, float, PLINTH, WIDTH, WORLD_GLSL } from './world.js';

const COLUMNS = 320;
const ROWS = 110;

/**
 * Vertices are stored as (x from -1 to 1, wall height from 0 to 1, day from 0 to 1).
 * Rows crowd toward expiration, where the surface bends fastest.
 */
function topGeometry() {
  const points = [];
  const index = [];
  for (let r = 0; r <= ROWS; r++) {
    const day = 1 - (1 - r / ROWS) ** 2.2;
    for (let c = 0; c <= COLUMNS; c++) points.push((c / COLUMNS) * 2 - 1, 1, day);
  }
  const stride = COLUMNS + 1;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLUMNS; c++) {
      const a = r * stride + c;
      index.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1);
    }
  }
  return build(points, new Array(points.length / 3).fill([0, 1, 0]).flat(), index);
}

function wallGeometry() {
  const points = [];
  const normals = [];
  const index = [];
  const strip = (count, at, normal, reversed) => {
    const start = points.length / 3;
    for (let i = 0; i <= count; i++) {
      const [x, day] = at(i / count);
      points.push(x, 0, day, x, 1, day);
      normals.push(...normal, ...normal);
      if (i === count) break;
      const a = start + i * 2;
      if (reversed) index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      else index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
  };
  const crowd = (t) => 1 - (1 - t) ** 2.2;
  strip(COLUMNS, (t) => [t * 2 - 1, 1], [0, 0, 1], false);
  strip(COLUMNS, (t) => [t * 2 - 1, 0], [0, 0, -1], true);
  strip(ROWS, (t) => [1, crowd(t)], [1, 0, 0], true);
  strip(ROWS, (t) => [-1, crowd(t)], [-1, 0, 0], false);
  return build(points, normals, index);
}

function build(points, normals, index) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex(index);
  return geometry;
}

const VERTEX_HEAD = /* glsl */ `
${WORLD_GLSL}
varying vec2 vSpot; // stock price, day
varying float vHeight;
`;

// A column that lands within half a step of a strike moves onto it, so the bend
// at expiration is a true corner and not a clipped one.
const VERTEX_BODY = /* glsl */ `
  float spot = 100.0 + position.x * uHalf;
  float reach = uHalf / ${COLUMNS}.0;
  for (int i = 0; i < uCount; i++) {
    if (uLegs[i].x != 0.0 && abs(spot - uLegs[i].y) < reach) spot = uLegs[i].y;
  }
  vSpot = vec2(spot, position.z * uSpan);
  vec3 transformed = place(vSpot.x, vSpot.y);
  transformed.y *= position.y;
  vHeight = transformed.y;
`;

const FRAGMENT_HEAD = /* glsl */ `
${WORLD_GLSL}
varying vec2 vSpot;
varying float vHeight;
uniform vec3 uGain, uPain, uPlus, uMinus, uStone, uStrike;
uniform vec2 uReach;       // the largest loss and gain in view
uniform vec4 uGreekReach;  // strong values of delta, gamma, theta, vega
uniform ivec2 uPaint;      // color mode: from, to
uniform float uPaintMix, uStep, uDayStep, uPriceStep, uHeld;
uniform vec2 uYou;

// Lines a set number of pixels wide where a smooth value crosses zero. The change
// per pixel is measured on the value itself: after abs() or fract() it would break
// on the very pixels the line runs through.
float crossing(float distance, float perPixel, float width) {
  return 1.0 - smoothstep(width - 0.5, width + 0.5, distance / max(perPixel, 1e-6));
}
float lineAt(float value, float width) { return crossing(abs(value), fwidth(value), width); }
float everyStep(float value, float width) {
  float perPixel = fwidth(value);
  return crossing(abs(fract(value - 0.5) - 0.5), perPixel, width) * smoothstep(0.45, 0.15, perPixel);
}
vec3 paint(int mode, Book b) {
  if (mode == 0) {
    bool gain = b.profit > 0.0;
    float strength = clamp(abs(b.profit) / (gain ? uReach.y : uReach.x), 0.0, 1.0);
    return mix(uStone, gain ? uGain : uPain, 0.25 + 0.75 * strength);
  }
  vec4 pick = vec4(equal(ivec4(mode), ivec4(1, 2, 3, 4)));
  float value = dot(pick, vec4(b.delta, b.gamma, b.theta, b.vega));
  float strength = clamp(abs(value) / dot(pick, uGreekReach), 0.0, 1.0);
  return mix(uStone, value > 0.0 ? uPlus : uMinus, pow(strength, 0.9));
}
`;

const TOP_COLOR = /* glsl */ `
  Book here = bookAt(vSpot.x, vSpot.y);
  float xSlope = here.delta * uScale * uHalf / ${float(WIDTH / 2)};
  float zSlope = here.theta * uScale * uSpan / ${float(DEPTH)};
  float steep = length(vec2(xSlope, zSlope));

  vec3 stone = mix(paint(uPaint.x, here), paint(uPaint.y, here), uPaintMix);

  // One standard deviation around where the stock is likely to be.
  float years = max(vSpot.y, 0.02) / 365.0;
  float away = (log(vSpot.x / 100.0) - (uRate - uDividend - 0.5 * uVol * uVol) * years) / (uVol * sqrt(years));
  stone *= mix(1.0, 0.62, smoothstep(0.9, 1.9, abs(away)));
  float cone = crossing(abs(abs(away) - 1.0), fwidth(away), 0.8) * step(0.45, fract(vSpot.y / uSpan * 26.0)) * smoothstep(0.02, 0.06, vSpot.y / uSpan);

  float level = here.profit / uStep;
  float slopeFade = smoothstep(0.015, 0.06, steep);
  float contour = everyStep(level, 0.55) * slopeFade;
  float major = everyStep(level / 5.0, 0.8) * slopeFade;
  float zero = lineAt(here.profit, 1.3) * smoothstep(0.004, 0.02, steep);
  float grid = max(everyStep((vSpot.x - 100.0) / uPriceStep, 0.5), everyStep(vSpot.y / uDayStep, 0.5));
  float you = max(lineAt(vSpot.x - uYou.x, 0.7), lineAt(vSpot.y - uYou.y, 0.7));
  float ridge = lineAt(uSpan - vSpot.y, 2.0);
  float strike = 0.0;
  float spotPixel = fwidth(vSpot.x);
  for (int i = 0; i < uCount; i++) {
    vec4 leg = uLegs[i];
    if (leg.x == 0.0 || abs(leg.w) < 1.0) continue;
    float on = crossing(abs(vSpot.x - leg.y), spotPixel, 0.8);
    strike = max(strike, on * (abs(leg.y - uHeld) < 0.6 ? 1.0 : 0.5));
  }

  float white = max(max(contour * 0.3, major * 0.5), max(grid * 0.06, max(cone * 0.6, you * 0.42)));
  float crisp = max(zero, ridge * 0.92);
  diffuseColor.rgb = mix(stone, vec3(0.0), max(crisp, strike));
  vec3 glow = vec3(white) * (0.5 + stone) + uStrike * strike * 0.8;
  glow = mix(glow, vec3(0.95), crisp);
`;

const WALL_COLOR = /* glsl */ `
  float top = heightOf(bookAt(vSpot.x, vSpot.y).profit);
  float ground = heightOf(0.0);
  float value = uLow + (vHeight - ${float(PLINTH)}) / uScale;
  bool front = vSpot.y > uSpan * 0.9999;
  float under = top - vHeight;
  vec3 stone = uStone * 0.55;
  if (front) {
    float gain = step(ground, vHeight) * step(0.0, top - ground);
    float pain = step(top, ground);
    stone = mix(stone, uGain, gain * 0.62);
    stone = mix(stone, uPain, pain * 0.5 * exp(-under * 2.2));
  }
  float strata = everyStep(value / uStep, 0.5) * step(vHeight, max(top, 0.0));
  float zero = lineAt(vHeight - ground, 0.8);
  float ridge = front ? lineAt(under, 2.2) : lineAt(under, 0.8) * 0.4;
  float strike = 0.0;
  float spotPixel = fwidth(vSpot.x);
  for (int i = 0; i < uCount; i++) {
    vec4 leg = uLegs[i];
    if (!front || leg.x == 0.0 || abs(leg.w) < 1.0) continue;
    strike = max(strike, crossing(abs(vSpot.x - leg.y), spotPixel, 0.8) * (abs(leg.y - uHeld) < 0.6 ? 1.0 : 0.55));
  }
  float crisp = max(ridge, zero * (front ? 0.55 : 0.2));
  diffuseColor.rgb = mix(stone, vec3(0.0), max(crisp, strike));
  vec3 glow = vec3(strata * 0.045) + uStrike * strike * 0.8;
  glow = mix(glow, vec3(0.95), crisp);
`;

const TOP_NORMAL = /* glsl */ `
  normal = normalize((viewMatrix * vec4(normalize(vec3(-xSlope, 1.0, -zSlope)), 0.0)).xyz);
`;

/** A standard lit material whose shape and color come from the pricing formula. */
function sculpted(name, uniforms, color, normal = '') {
  const material = new MeshStandardMaterial({ roughness: 0.62, metalness: 0.05 });
  // Without its own key, three.js would reuse one compiled program for both materials.
  material.customProgramCacheKey = () => name;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', VERTEX_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace('#include <color_fragment>', color)
      .replace('#include <normal_fragment_maps>', normal)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;');
  };
  return material;
}

/** The same shape again for the shadow map. */
function shadowed(uniforms) {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', VERTEX_BODY);
  };
  return material;
}

export const PAINTS = ['profit', 'delta', 'gamma', 'theta', 'vega'];

export class Terrain {
  constructor(world) {
    this.uniforms = {
      ...world,
      uGain: { value: new Color('#16a34e') },
      uPain: { value: new Color('#b02a24') },
      uPlus: { value: new Color('#ff9f1c') },
      uMinus: { value: new Color('#7a5cff') },
      uStone: { value: new Color('#26282c') },
      uStrike: { value: new Color('#2997ff') },
      uReach: { value: { x: 1, y: 1 } },
      uGreekReach: { value: { x: 1, y: 1, z: 1, w: 1 } },
      uPaint: { value: { x: 0, y: 0 } },
      uPaintMix: { value: 1 },
      uStep: { value: 50 },
      uDayStep: { value: 5 },
      uPriceStep: { value: 5 },
      uHeld: { value: -1 },
      uYou: { value: { x: 100, y: 0 } },
    };
    this.group = new Group();
    for (const [name, geometry, color, normal] of [['top', topGeometry(), TOP_COLOR, TOP_NORMAL], ['wall', wallGeometry(), WALL_COLOR]]) {
      const mesh = new Mesh(geometry, sculpted(name, this.uniforms, color, normal));
      mesh.customDepthMaterial = shadowed(this.uniforms);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false; // the shader moves the vertices, so stored bounds mean nothing
      this.group.add(mesh);
    }
  }
}
