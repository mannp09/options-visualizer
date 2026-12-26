// Play It Out: one random walk across the hill, or two hundred at once.

import { chanceOfProfit } from '../core/outcome.js';
import { explain, Tally, walk } from '../core/paths.js';
import { dayName, percent, signed, stock } from './format.js';

const WALK_SECONDS = 8;
const BATCH = 200;
const BATCH_SECONDS = 4.5;
const LIFE = 0.3; // part of the batch time that one walk takes
const POINTS = 40; // corners per walk in the crowd
const HINT = 'Drag the white marker over the hill, or pull a blue strike along the edge.';

const still = matchMedia('(prefers-reduced-motion: reduce)');

export class Player {
  /** `stage` is null when the browser has no WebGL. */
  constructor({ stage, session, play, swarm, caption }) {
    Object.assign(this, { stage, session, playButton: play, swarmButton: swarm, caption });
    this.seed = 1;
    this.clear();
    play.addEventListener('click', () => this.togglePlay());
    swarm.addEventListener('click', () => this.runBatch());
    session.subscribe((what, by) => {
      if (what === 'trade' || (what === 'marker' && by === 'hand' && this.walk)) this.clear();
    });
  }

  clear() {
    this.run = null; // the animation in progress
    this.walk = null;
    this.tally = null;
    this.stage?.path.set([]);
    this.stage?.swarm.set([]);
    this.stage?.histogram.hide();
    this.stage?.request();
    this.playButton.textContent = 'Play It Out';
    this.swarmButton.textContent = `Run ${BATCH} Paths`;
    this.say(HINT);
  }

  /** Changing words are only announced once they stop changing. */
  say(text, moving = false) {
    this.caption.setAttribute('aria-live', moving ? 'off' : 'polite');
    this.caption.textContent = text;
  }

  /** Move `clock` from where it is to 1 over `seconds`, calling `frame` each time. */
  animate(clock, seconds, frame, done) {
    const run = {};
    this.run = run;
    let last = performance.now();
    const tick = (time) => {
      if (this.run !== run) return;
      clock = still.matches ? 1 : Math.min(1, clock + Math.min(0.05, Math.max(0, time - last) / 1000) / seconds);
      last = time;
      frame(clock);
      this.stage?.request();
      if (clock < 1) requestAnimationFrame(tick);
      else {
        this.run = null;
        done();
      }
    };
    requestAnimationFrame(tick);
  }

  togglePlay() {
    if (this.walk && this.run) {
      this.run = null;
      this.playButton.textContent = 'Resume';
      return;
    }
    if (!this.walk || this.walk.clock >= 1) this.newWalk();
    this.playButton.textContent = 'Pause';
    this.animate(this.walk.clock, WALK_SECONDS, (clock) => this.stand(clock), () => {
      this.playButton.textContent = 'Play Another';
    });
  }

  newWalk() {
    const { position } = this.session;
    this.clear();
    const prices = walk(position, this.seed++ * 7919);
    this.walk = { prices, parts: explain(position, prices), clock: 0 };
    const last = prices.length - 1;
    this.stage?.path.set([{ points: Array.from(prices, (spot, i) => [spot, (i / last) * position.span]) }]);
  }

  /** Put the marker on the walk at `clock`, from 0 (today) to 1 (expiration). */
  stand(clock) {
    const { prices, parts } = this.walk;
    const { span } = this.session.position;
    this.walk.clock = clock;
    const at = clock * (prices.length - 1);
    const i = Math.min(Math.floor(at), prices.length - 2);
    const between = (list) => list[i] + (list[i + 1] - list[i]) * (at - i);
    if (this.stage) this.stage.path.uniforms.uClock.value = clock;
    const spot = between(prices);
    this.session.place({ spot, day: clock * span }, 'walk');
    const jump = Math.abs(parts.profit[0]) > 0.5 ? `, the jump ${signed(parts.profit[0])}` : '';
    this.say(
      `${dayName(clock * span, span)}: ${stock(spot)}. Time ${signed(between(parts.time))}, price moves ${signed(between(parts.moves))}${jump}.`,
      clock < 1,
    );
  }

  /** The day slider rides along the walk when there is one. */
  scrub(day) {
    if (!this.walk) {
      this.session.place({ day });
      return;
    }
    this.run = null;
    const clock = day / this.session.position.span;
    this.playButton.textContent = clock < 1 ? 'Resume' : 'Play Another';
    this.stand(clock);
  }

  runBatch() {
    const { position, frame } = this.session;
    if (this.run && this.tally) return; // the last batch is still walking
    if (this.walk) this.clear();
    const tally = this.tally ?? new Tally();
    const lines = [];
    const batch = Array.from({ length: BATCH }, (_, i) => {
      const prices = walk(position, this.seed++ * 104729, POINTS / position.span);
      const born = (i / BATCH) * (1 - LIFE);
      const last = prices.length - 1;
      lines.push({ born, points: Array.from(prices, (spot, k) => [spot, (k / last) * position.span]) });
      return { ending: prices[last], done: born + LIFE };
    });
    this.tally = tally;
    const chance = percent(chanceOfProfit(position), 1);
    let landed = 0;
    if (this.stage) {
      this.stage.swarm.set(lines);
      this.stage.swarm.uniforms.uLife.value = LIFE;
    }
    const frameAt = (clock) => {
      while (landed < BATCH && batch[landed].done <= clock + 1e-9) {
        const { ending } = batch[landed++];
        tally.add(ending, position.profit(ending, position.span));
      }
      if (this.stage) {
        this.stage.swarm.uniforms.uClock.value = clock;
        this.stage.histogram.show(position, frame.half, tally.endings, Math.max(BATCH, tally.count));
      }
      this.say(
        `${tally.count} paths: ${percent(tally.winRate, 1)} ended with a profit. The model says ${chance}. Average result ${signed(tally.average)}.`,
        clock < 1,
      );
    };
    this.animate(0, BATCH_SECONDS, frameAt, () => {
      this.swarmButton.textContent = `Run ${BATCH} More`;
    });
  }
}
