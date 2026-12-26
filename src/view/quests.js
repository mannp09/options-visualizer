// Challenges: the cards to pick from and the panel that follows one in progress.

import { CHALLENGES, judge } from '../content/challenges.js';
import { el } from './dom.js';
import { percent, signed } from './format.js';

const write = ({ value, chance, daily }) => {
  if (value === undefined) return '';
  if (chance) return percent(value, 1);
  if (value === -Infinity) return 'No Limit';
  return daily ? `${signed(value, 2)} A Day` : signed(value);
};

export class Quests {
  /** `toggle(running)` lets the page swap the strategy tabs for the panel. */
  constructor({ list, panel }, session, toggle) {
    Object.assign(this, { panel, session, toggle });
    this.current = null;
    this.solved = new Set();
    this.buttons = CHALLENGES.map((challenge) => {
      const button = el('button', { type: 'button', class: 'pill primary' }, 'Start');
      button.setAttribute('aria-label', `Start: ${challenge.title}`);
      button.addEventListener('click', () => this.start(challenge));
      list.append(el('li', { class: 'card' }, el('h3', {}, challenge.title), el('p', {}, challenge.brief), button));
      return button;
    });
    session.subscribe(() => this.check());
  }

  start(challenge) {
    const { session, panel } = this;
    this.current = null; // no checking while the board is being set up
    session.change(challenge.start);
    session.place(challenge.marker);
    session.paint(challenge.color);
    this.won = false;

    this.title = el('h2', {}, challenge.title);
    this.text = el('p', { role: 'status' }, challenge.brief);
    this.goals = challenge.goals.map(({ text }) => {
      const value = el('output');
      const item = el('li', {}, el('span', {}, text), value);
      return { item, value };
    });
    this.hint = el('button', { type: 'button', class: 'pill' }, 'Hint');
    this.hint.addEventListener('click', () => {
      this.text.append(el('span', { class: 'quest-hint' }, challenge.hint));
      this.hint.disabled = true;
    }, { once: true });
    const leave = el('button', { type: 'button', class: 'pill' }, 'Leave');
    leave.addEventListener('click', () => this.stop());
    this.box = el('div', { class: 'quest' },
      el('div', {}, this.title, this.text),
      el('ul', { class: 'goals' }, ...this.goals.map(({ item }) => item)),
      el('div', { class: 'quest-buttons' }, this.hint, leave));
    panel.replaceChildren(this.box);
    this.current = challenge;
    this.toggle(true);
    this.check();
  }

  stop() {
    this.current = null;
    this.panel.replaceChildren();
    this.toggle(false);
  }

  check() {
    if (!this.current) return;
    const { goals, solved } = judge(this.current, this.session.trade, this.session.marker);
    goals.forEach((goal, i) => {
      this.goals[i].item.classList.toggle('met', goal.met);
      this.goals[i].value.textContent = write(goal);
    });
    if (solved && !this.won) this.win();
  }

  win() {
    const index = CHALLENGES.indexOf(this.current);
    this.won = true;
    this.solved.add(this.current.id);
    const next = [...CHALLENGES.slice(index + 1), ...CHALLENGES.slice(0, index)].find(({ id }) => !this.solved.has(id));
    this.title.textContent = next ? 'You Got It' : 'All Four Solved';
    this.text.textContent = this.current.lesson;
    this.box.classList.add('solved');
    const onward = el('button', { type: 'button', class: 'pill primary' }, 'Next');
    if (next) {
      onward.setAttribute('aria-label', `Next challenge: ${next.title}`);
      onward.addEventListener('click', () => this.start(next));
      this.hint.replaceWith(onward);
    } else this.hint.remove();
    this.buttons[index].textContent = 'Solved, Play Again';
    this.buttons[index].className = 'pill done';
    this.buttons[index].setAttribute('aria-label', `Solved, play again: ${this.current.title}`);
  }
}
