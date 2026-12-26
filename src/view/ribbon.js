// Lines with a real width in pixels. WebGL draws lines one pixel thin, so each
// piece of a line is a small flat strip that always faces the camera.

import {
  BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial, Sphere, Vector2, Vector3,
} from '../../vendor/three/three.module.min.js';
import { float, WIDTH, WORLD_GLSL } from './world.js';

const CORNERS = [[0, -1], [0, 1], [1, -1], [1, 1]];

/** `lines` is a list of { points: [[a, b], ...], born }. Each point is two numbers. */
function ribbonGeometry(lines) {
  const pieces = lines.reduce((sum, line) => sum + line.points.length - 1, 0);
  const from = new Float32Array(pieces * 8);
  const to = new Float32Array(pieces * 8);
  const corner = new Float32Array(pieces * 8);
  const born = new Float32Array(pieces * 4);
  const index = new Uint32Array(pieces * 6);
  let piece = 0;
  for (const line of lines) {
    for (let i = 1; i < line.points.length; i++, piece++) {
      CORNERS.forEach((c, k) => {
        const v = piece * 4 + k;
        from.set(line.points[i - 1], v * 2);
        to.set(line.points[i], v * 2);
        corner.set(c, v * 2);
        born[v] = line.born ?? 0;
      });
      const a = piece * 4;
      index.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], piece * 6);
    }
  }
  const geometry = new BufferGeometry();
  // three.js counts vertices from `position`, so the start points go by that name.
  geometry.setAttribute('position', new BufferAttribute(from, 2));
  geometry.setAttribute('aTo', new BufferAttribute(to, 2));
  geometry.setAttribute('aCorner', new BufferAttribute(corner, 2));
  geometry.setAttribute('aBorn', new BufferAttribute(born, 1));
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.boundingSphere = new Sphere(new Vector3(), WIDTH); // the shader decides where points go
  return geometry;
}

/** Ribbons lying on the hill: points are (stock price, day). */
export const ON_HILL = 'vec3 at(vec2 p) { return place(p.x, p.y) + vec3(0.0, 0.03, 0.0); }';
/** Ribbons standing upright in front of the hill: points are (x, y) in the room. */
export const standingAt = (z) => `vec3 at(vec2 p) { return vec3(p, ${float(z)}); }`;

export class Ribbon {
  constructor(world, { place, width, color = '#ffffff', base = 1, head = 0 }) {
    this.uniforms = {
      ...world,
      uScreen: { value: new Vector2(1, 1) },
      uWidth: { value: width },
      uColor: { value: new Color(color) },
      uBase: { value: base }, // opacity of the whole line
      uHead: { value: head }, // extra opacity near the moving tip
      uClock: { value: 1 },
      uLife: { value: 1 },
    };
    this.mesh = new Mesh(ribbonGeometry([]), new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec2 aTo, aCorner;
        attribute float aBorn;
        uniform vec2 uScreen;
        uniform float uWidth, uClock, uLife;
        varying float vPart, vGrown, vSide, vAcross;
        ${WORLD_GLSL}
        ${place}
        void main() {
          vec2 start = position.xy;
          vec3 first = at(start);
          vec3 second = at(aTo);
          vec4 a = projectionMatrix * viewMatrix * vec4(first, 1.0);
          vec4 b = projectionMatrix * viewMatrix * vec4(second, 1.0);
          vec2 along = (b.xy / b.w - a.xy / a.w) * uScreen;
          along = length(along) > 1e-5 ? normalize(along) : vec2(1.0, 0.0);
          vec4 point = mix(a, b, aCorner.x);
          float half_ = uWidth * 0.5 + 1.0;
          vec2 offset = vec2(-along.y, along.x) * aCorner.y * half_ + along * (aCorner.x * 2.0 - 1.0) * 0.25 * uWidth;
          point.xy += offset / uScreen * 2.0 * point.w;
          vPart = mix(start.y, aTo.y, aCorner.x) / uSpan;
          vGrown = clamp((uClock - aBorn) / uLife, 0.0, 1.0);
          vSide = aCorner.y * half_;
          vAcross = mix(first.x, second.x, aCorner.x);
          gl_Position = point;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uWidth, uBase, uHead;
        varying float vPart, vGrown, vSide, vAcross;
        void main() {
          if (abs(vAcross) > ${float(WIDTH / 2)}) discard; // walked off the edge of the hill
          float edge = 1.0 - smoothstep(uWidth * 0.5 - 0.5, uWidth * 0.5 + 0.5, abs(vSide));
          float tip = uHead > 0.0 ? step(vPart, vGrown) * step(0.0001, vGrown) : 1.0;
          float bright = uHead * exp(-(vGrown - vPart) * 14.0) * (1.0 - smoothstep(0.96, 1.0, vGrown));
          gl_FragColor = vec4(uColor, edge * tip * min(1.0, uBase + bright));
          if (gl_FragColor.a < 0.004) discard;
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.visible = false;
  }

  /** Draw these lines, or nothing when the list is empty. */
  set(lines) {
    this.mesh.geometry.dispose();
    this.mesh.geometry = ribbonGeometry(lines);
    this.mesh.visible = lines.length > 0;
  }
}
