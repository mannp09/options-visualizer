// Wiring: one session, and every view listening to it.

import { COLOR_NOTES } from './content/colors.js';
import { PRESETS, recognize } from './content/presets.js';
import { parseHash, toHash } from './core/share.js';
import { MARKET, Session } from './core/session.js';
import { Desk } from './view/desk.js';
import { choices, el, fill } from './view/dom.js';
import { dayName } from './view/format.js';
import { Grips } from './view/grips.js';
import { Labels } from './view/labels.js';
import { legend, readout } from './view/readout.js';
import { orbit } from './view/orbit.js';
import { Player } from './view/player.js';
import { Quests } from './view/quests.js';
import { PriceSlice, TimeSlice } from './view/slices.js';
import { solver } from './view/solver.js';
import { Stage } from './view/stage.js';

const $ = (id) => document.getElementById(id);
const FIRST = PRESETS.find((preset) => preset.id === 'iron-condor');

const session = new Session({ legs: FIRST.legs, ...parseHash(location.hash) });

/** The 3D scene, or null when the browser has no WebGL. */
function openStage() {
  try {
    return new Stage($('scene'), session);
  } catch {
    $('scene').hidden = true;
    $('no-webgl').hidden = false;
    $('views').hidden = true;
    return null;
  }
}

const stage = openStage();
const player = new Player({ stage, session, play: $('play'), swarm: $('swarm'), caption: $('caption') });

if (stage) {
  const labels = new Labels($('overlay'));
  const grips = new Grips($('overlay'), stage, session);
  stage.extras.push(() => labels.draw(stage, grips.draw(stage)));
  const markView = choices($('views'), [['model', 'Model'], ['front', 'Front'], ['above', 'Above']], (name) => {
    stage.view.look(name);
    stage.request();
    markView(name);
  });
  markView('model');
  orbit($('scene'), stage, {
    tap: (event) => {
      const spot = stage.under(event);
      if (spot) session.place({ spot: Math.round(spot.spot * 4) / 4, day: Math.round(spot.day) });
    },
    turned: () => markView(stage.view.name),
  });
  session.subscribe((what) => {
    stage.follow(what);
    if (what === 'trade') grips.rebuild();
  });
}

const markPreset = choices($('presets'), PRESETS.map((preset) => [preset, preset.tab]), (preset) => session.change({ legs: preset.legs }));
new Desk({ name: $('trade-name'), cost: $('trade-cost'), stats: $('stats'), tabs: $('desk-tabs'), market: $('market'), legs: $('legs') }, session);
new Quests({ list: $('quests'), panel: $('quest') }, session, (running) => {
  $('presets-wrap').hidden = running;
  $('quest').hidden = !running;
  if (running) $('hill').scrollIntoView();
});
solver($('solver'), session);

const color = $('color');
for (const [value, { label }] of Object.entries(COLOR_NOTES)) color.append(el('option', { value }, label));
color.addEventListener('change', () => session.paint(color.value));

const day = $('day');
day.addEventListener('input', () => player.scrub(Number(day.value)));

const slices = [new PriceSlice($('slice-cards'), session), new TimeSlice($('slice-cards'), session, player)];
const showReadout = readout($('readout'), session);
const showLegend = legend($('scale'), $('color-note'), session);

let saving = 0;
function refresh(what) {
  const { marker, position, trade } = session;
  showReadout();
  for (const slice of slices) slice.draw();
  day.max = position.span;
  day.value = marker.day;
  $('day-label').textContent = dayName(marker.day, position.span);
  day.setAttribute('aria-valuetext', dayName(marker.day, position.span));
  fill(day);
  if (what === 'marker') return;
  color.value = session.color;
  showLegend();
  const { id } = recognize(trade.legs);
  markPreset(PRESETS.find((preset) => preset.id === id));
  // Browsers limit how often the address may change, so wait for a pause.
  clearTimeout(saving);
  if (what) saving = setTimeout(() => history.replaceState(null, '', toHash({ ...trade, color: session.color })), 300);
}
session.subscribe(refresh);
refresh();

addEventListener('hashchange', () => {
  const { color: paint, ...trade } = parseHash(location.hash);
  if (!trade.legs) return;
  session.change({ ...MARKET, ...trade });
  if (paint) session.paint(paint);
});
