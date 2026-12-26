// The waterline: a faint sheet of glass where profit is zero.

import { Mesh, PlaneGeometry, ShaderMaterial } from '../../vendor/three/three.module.min.js';
import { DEPTH, WIDTH } from './world.js';

const MARGIN = 0.05;

export function glassSheet() {
  const width = WIDTH + MARGIN * 2;
  const depth = DEPTH + MARGIN * 2;
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uSize: { value: [width, depth] } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec2 uSize;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vec2 edge = min(vUv, 1.0 - vUv) * uSize;
        float border = min(edge.x, edge.y);
        float rim = 1.0 - smoothstep(0.4, 1.4, border / max(fwidth(border), 1e-5));
        float glance = 1.0 - abs(normalize(cameraPosition - vWorld).y);
        float sheen = 0.035 + 0.12 * pow(glance, 3.0);
        gl_FragColor = vec4(vec3(0.78, 0.88, 1.0), sheen + rim * 0.34);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 2;
  return mesh;
}
