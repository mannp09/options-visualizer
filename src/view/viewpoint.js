// The camera: it circles the hill and always keeps the whole model in frame, so
// turning, resizing and rotating a phone never lose anything.

import { PerspectiveCamera, Vector3 } from '../../vendor/three/three.module.min.js';
import { DEPTH, FRONT, HEIGHT, PLINTH, WIDTH } from './world.js';

const VIEWS = {
  model: { turn: 0.5, tilt: 0.56 },
  front: { turn: 0, tilt: 0.035 },
  above: { turn: 0, tilt: 1.5 },
};
const TURN = 0.95; // the farthest the camera swings to a side
const TILT = [0.035, 1.5];
const ZOOM = [1, 2.4];
const GLIDE = 0.16; // seconds to cover 63% of a move

const within = (value, [low, high]) => Math.min(high, Math.max(low, value));

const x = WIDTH / 2;
const z = DEPTH / 2;
const CORNERS = [-x, x].flatMap((px) => [
  new Vector3(px, 0, -z), new Vector3(px, 0, z), new Vector3(px, PLINTH + HEIGHT, -z), new Vector3(px, PLINTH + HEIGHT, z),
  new Vector3(px, 0, FRONT + 0.55),
]);

export class Viewpoint {
  constructor() {
    this.camera = new PerspectiveCamera(24, 1, 1, 200);
    this.now = { ...VIEWS.model, zoom: 1 };
    this.goal = { ...this.now };
    this.name = 'model';
    this.settled = false;
    this.size = { width: 1, height: 1 };
    this.margin = { left: 60, right: 60, top: 30, bottom: 50 };
  }

  look(name) {
    this.name = name;
    Object.assign(this.goal, VIEWS[name], { zoom: 1 });
    this.settled = false;
  }

  /** Swing by an angle in radians. */
  swing(turn, tilt) {
    this.name = null;
    this.goal.turn = within(this.goal.turn + turn, [-TURN, TURN]);
    this.goal.tilt = within(this.goal.tilt + tilt, TILT);
    this.settled = false;
  }

  zoom(factor) {
    this.goal.zoom = within(this.goal.zoom * factor, ZOOM);
    this.settled = false;
  }

  resize(width, height, margin) {
    this.size = { width, height };
    this.margin = margin;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.settled = false;
  }

  step(seconds) {
    if (this.settled) return;
    const amount = 1 - Math.exp(-seconds / GLIDE);
    let moving = false;
    for (const key of Object.keys(this.now)) {
      const gap = this.goal[key] - this.now[key];
      if (Math.abs(gap) < 0.0004 || amount === 1) this.now[key] = this.goal[key];
      else {
        this.now[key] += gap * amount;
        moving = true;
      }
    }
    this.settled = !moving;
    this.frame();
  }

  /** Back away and slide sideways until the model fills the space between the margins. */
  frame() {
    const { camera, size, margin } = this;
    const { turn, tilt, zoom } = this.now;
    const away = new Vector3(Math.sin(turn) * Math.cos(tilt), Math.sin(tilt), Math.cos(turn) * Math.cos(tilt));
    const target = new Vector3(0, 1.4, 0);
    const box = {
      left: -1 + (2 * margin.left) / size.width, right: 1 - (2 * margin.right) / size.width,
      bottom: -1 + (2 * margin.bottom) / size.height, top: 1 - (2 * margin.top) / size.height,
    };
    const reach = Math.tan((camera.fov * Math.PI) / 360);
    const point = new Vector3();
    const right = new Vector3();
    const up = new Vector3();
    let distance = 30;
    for (let i = 0; i < 8; i++) {
      camera.position.copy(target).addScaledVector(away, distance);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let [l, r, b, t] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const corner of CORNERS) {
        point.copy(corner).project(camera);
        l = Math.min(l, point.x);
        r = Math.max(r, point.x);
        b = Math.min(b, point.y);
        t = Math.max(t, point.y);
      }
      camera.matrixWorld.extractBasis(right, up, point);
      const tall = distance * reach;
      target.addScaledVector(right, ((l + r) / 2 - (box.left + box.right) / 2) * tall * camera.aspect);
      target.addScaledVector(up, ((b + t) / 2 - (box.bottom + box.top) / 2) * tall);
      distance *= Math.max((r - l) / (box.right - box.left), (t - b) / (box.top - box.bottom));
    }
    camera.position.copy(target).addScaledVector(away, distance / zoom);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
}
