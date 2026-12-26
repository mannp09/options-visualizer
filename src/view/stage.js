// The room: renderer, light, floor and the loop. It draws only when something
// moves, and never while the page is hidden or the scene is off screen.

import {
  Color, DirectionalLight, Mesh, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PlaneGeometry,
  PMREMGenerator, Raycaster, Scene, SphereGeometry, SpotLight, Vector2, Vector3, WebGLRenderer,
} from '../../vendor/three/three.module.min.js';
import { RoomEnvironment } from '../../vendor/three/RoomEnvironment.js';
import { greekPeaks, roundStep } from '../core/frame.js';
import { Morph } from '../core/morph.js';
import { SPOT } from '../core/trade.js';
import { glassSheet } from './glass.js';
import { Histogram } from './histogram.js';
import { ON_HILL, Ribbon } from './ribbon.js';
import { PAINTS, Terrain } from './terrain.js';
import { Viewpoint } from './viewpoint.js';
import { dayOf, FRONT, spotOf, syncWorld, worldUniforms, xOf, yOf, zOf } from './world.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const PAINT_SECONDS = 0.35;

/** A dark floor that fades to the black of the page before it reaches an edge. */
function floor() {
  const material = new MeshStandardMaterial({ color: new Color('#17181b'), roughness: 0.85, transparent: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFloor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFloor;')
      .replace('#include <color_fragment>', 'diffuseColor.a = pow(smoothstep(1.0, 0.45, length(vFloor / vec2(8.6, 7.2))), 1.5);');
  };
  const mesh = new Mesh(new PlaneGeometry(18, 15), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

export class Stage {
  constructor(canvas, session) {
    this.canvas = canvas;
    this.session = session;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;

    this.morph = new Morph();
    this.view = new Viewpoint();
    this.world = worldUniforms();
    this.scene = new Scene();
    this.light();

    this.terrain = new Terrain(this.world);
    this.glass = glassSheet();
    this.histogram = new Histogram(this.world);
    this.path = new Ribbon(this.world, { place: ON_HILL, width: 2.6, base: 1, head: 1 });
    this.swarm = new Ribbon(this.world, { place: ON_HILL, width: 1.4, base: 0.11, head: 0.9 });
    this.marker = new Mesh(new SphereGeometry(0.13, 32, 24), new MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.45, roughness: 0.25 }));
    this.marker.castShadow = true;
    this.scene.add(floor(), this.terrain.group, this.glass, this.histogram.group, this.path.mesh, this.swarm.mesh, this.marker);

    this.extras = []; // called after every frame: labels, grips
    this.tickers = new Set(); // called before every frame; return true to keep going
    this.queued = false;
    this.visible = true;
    this.last = 0;
    this.margin = (width) => (width < 480 ? { left: 44, right: 58, top: 76, bottom: 68 } : { left: 60, right: 60, top: 54, bottom: 68 });

    new ResizeObserver(() => this.resize()).observe(canvas);
    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.request();
    }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.request());
    this.follow('trade');
  }

  light() {
    const { scene, renderer } = this;
    const generator = new PMREMGenerator(renderer);
    scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.42;
    generator.dispose();
    // The main light rakes in from behind so every slope shows.
    const key = new SpotLight('#fff4e6', 2.7, 0, 0.62, 1, 0);
    key.position.set(-8, 11, -5.5);
    key.target.position.set(0, 0.8, 0.4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 5;
    key.shadow.camera.far = 26;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.05;
    key.shadow.radius = 5;
    const front = new DirectionalLight('#dfeaff', 0.75);
    front.position.set(5, 5, 10);
    scene.add(key, key.target, front);
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    for (const ribbon of [this.path, this.swarm, this.histogram.curve]) ribbon.uniforms.uScreen.value.set(width, height);
    this.view.resize(width, height, this.margin(width));
    // Draw now: a resized canvas is blank until the next frame.
    this.draw(0);
  }

  /** React to a change in the session. */
  follow(what) {
    const { session, morph, terrain } = this;
    const u = terrain.uniforms;
    if (what === 'trade') {
      morph.aim(session.position, session.trade.vol / 100, session.frame);
      const { low, high } = session.frame;
      u.uReach.value = { x: Math.max(-low, 1), y: Math.max(high, 1) };
      u.uStep.value = roundStep(high - low, 14);
      u.uDayStep.value = session.position.span > 45 ? 14 : 7;
      u.uPriceStep.value = session.frame.half > 25 ? 10 : 5;
    }
    if (what === 'color') {
      u.uPaint.value = { x: u.uPaint.value.y, y: PAINTS.indexOf(session.color) };
      u.uPaintMix.value = 0;
    }
    if (session.color !== 'profit' && what !== 'marker') {
      const { delta, gamma, theta, vega } = greekPeaks(session.position, session.frame.half);
      u.uGreekReach.value = { x: delta, y: gamma, z: theta, w: vega };
    }
    this.request();
  }

  hold(strike) {
    this.terrain.uniforms.uHeld.value = strike ?? -1;
    this.request();
  }

  request() {
    if (this.queued || !this.visible || document.hidden) return;
    this.queued = true;
    requestAnimationFrame((time) => {
      this.queued = false;
      const seconds = Math.min(0.05, (time - this.last) / 1000);
      this.last = time;
      this.draw(seconds);
    });
  }

  draw(seconds) {
    const { morph, view, session, marker } = this;
    const pace = still.matches ? Infinity : seconds;
    const mix = this.terrain.uniforms.uPaintMix;
    for (const tick of this.tickers) if (!tick(seconds)) this.tickers.delete(tick);
    morph.step(pace);
    view.step(pace);
    mix.value = Math.min(1, mix.value + pace / PAINT_SECONDS);
    syncWorld(this.world, morph);

    const { now } = morph;
    const { spot, day } = session.marker;
    this.glass.position.y = yOf(now, 0);
    marker.position.copy(this.point(spot, day)).y += 0.07;
    this.terrain.uniforms.uYou.value = { x: spot, y: day };
    this.renderer.render(this.scene, view.camera);
    for (const extra of this.extras) extra(this);

    if (!morph.settled || !view.settled || mix.value < 1 || this.tickers.size) this.request();
  }

  /** The point on the hill for a stock price and a day. */
  point(spot, day) {
    const { morph } = this;
    const { now } = morph;
    return new Vector3(xOf(now, spot), Math.max(0.12, yOf(now, morph.profit(spot, day))), zOf(now, day));
  }

  /** Where a point in the room appears on the canvas, in CSS pixels. */
  project(point) {
    const p = point.clone().project(this.view.camera);
    const { width, height } = this.view.size;
    return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
  }

  ray(event) {
    const box = this.canvas.getBoundingClientRect();
    const caster = new Raycaster();
    caster.setFromCamera(new Vector2(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    ), this.view.camera);
    return caster.ray;
  }

  /**
   * The spot on the hill under the pointer. Walks along the line of sight until it
   * dips below the surface, then closes in. With `reach`, a miss lands on the
   * nearest point at the marker's height, so a drag can run off the edge.
   */
  under(event, reach = false) {
    const { now } = this.morph;
    const ray = this.ray(event);
    const at = (t) => ray.at(t, new Vector3());
    const inside = (p) => Math.abs(p.x) <= xOf(now, SPOT + now.half) + 1e-3 && Math.abs(p.z) <= FRONT + 1e-3;
    const above = (p) => p.y - this.point(spotOf(now, p.x), dayOf(now, p.z)).y;
    const middle = ray.origin.length();
    let last = null;
    for (let t = middle - 9; t < middle + 9; t += 0.09) {
      const p = at(t);
      if (!inside(p)) {
        last = null;
        continue;
      }
      if (last !== null && above(p) <= 0) {
        let [a, b] = [last, t];
        for (let i = 0; i < 18; i++) {
          const half = (a + b) / 2;
          if (above(at(half)) > 0) a = half;
          else b = half;
        }
        const hit = at(b);
        return { spot: spotOf(now, hit.x), day: dayOf(now, hit.z) };
      }
      if (above(p) > 0) last = t;
    }
    if (!reach) return null;
    const flat = at((this.marker.position.y - ray.origin.y) / Math.min(ray.direction.y, -0.02));
    return { spot: spotOf(now, flat.x), day: dayOf(now, flat.z) };
  }

  /** The stock price on the front axis closest to the pointer. */
  frontSpot(clientX) {
    const { now } = this.morph;
    const x = clientX - this.canvas.getBoundingClientRect().left;
    let [low, high] = [SPOT - now.half * 1.5, SPOT + now.half * 1.5];
    for (let i = 0; i < 24; i++) {
      const middle = (low + high) / 2;
      if (this.project(new Vector3(xOf(now, middle), 0, FRONT)).x < x) low = middle;
      else high = middle;
    }
    return low;
  }
}
