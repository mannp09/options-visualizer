// Where the simulated walks ended: bars standing against the expiration wall,
// with the curve the model predicts drawn in front of them.

import {
  BoxGeometry, Color, Group, InstancedMesh, MeshStandardMaterial, Object3D,
} from '../../vendor/three/three.module.min.js';
import { chanceBelow, likelihood } from '../core/outcome.js';
import { bin } from '../core/paths.js';
import { SPOT } from '../core/trade.js';
import { Ribbon, standingAt } from './ribbon.js';
import { FRONT, WIDTH } from './world.js';

const BINS = 40;
const TALLEST = 1.5;
const THICK = 0.26;
const GAIN = new Color('#30d158');
const PAIN = new Color('#ff5f57');

export class Histogram {
  constructor(world) {
    this.group = new Group();
    this.bars = new InstancedMesh(
      new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new MeshStandardMaterial({ roughness: 0.45, metalness: 0 }),
      BINS,
    );
    this.bars.castShadow = true;
    this.bars.receiveShadow = true;
    this.bars.frustumCulled = false;
    this.curve = new Ribbon(world, { place: standingAt(FRONT + 0.08 + THICK), width: 2.5 });
    this.group.add(this.bars, this.curve.mesh);
    this.group.visible = false;
    this.seat = new Object3D();
  }

  /** `runs` is how many walks there will be in the end, so the bars grow toward the curve. */
  show(position, half, endings, runs) {
    const low = SPOT - half;
    const wide = (2 * half) / BINS;
    const chance = (i) => chanceBelow(position, low + (i + 1) * wide, position.span) - chanceBelow(position, low + i * wide, position.span);
    const most = Math.max(...Array.from({ length: BINS }, (_, i) => chance(i)));
    const counts = bin(endings, low, SPOT + half, BINS);
    counts.forEach((count, i) => {
      const spot = low + (i + 0.5) * wide;
      this.seat.position.set(((i + 0.5) / BINS - 0.5) * WIDTH, 0, FRONT + 0.04 + THICK / 2);
      this.seat.scale.set((WIDTH / BINS) * 0.82, Math.max(0.0001, (count / runs / most) * TALLEST), THICK);
      this.seat.updateMatrix();
      this.bars.setMatrixAt(i, this.seat.matrix);
      this.bars.setColorAt(i, position.profit(spot, position.span) > 0 ? GAIN : PAIN);
    });
    this.bars.instanceMatrix.needsUpdate = true;
    this.bars.instanceColor.needsUpdate = true;
    if (!this.group.visible) {
      const points = Array.from({ length: 121 }, (_, i) => {
        const spot = low + (i / 120) * 2 * half;
        return [(i / 120 - 0.5) * WIDTH, (likelihood(position, spot, position.span) * wide * TALLEST) / most];
      });
      this.curve.set([{ points }]);
    }
    this.group.visible = true;
  }

  hide() {
    this.group.visible = false;
  }
}
