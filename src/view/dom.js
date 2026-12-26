// Small helpers for building the page.

/** Make an element: el('button', { type: 'button', class: 'pill' }, 'Play'). */
export function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';

export function svg(tag, attributes = {}) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

/** Bring a button to the middle of a row that scrolls sideways, without moving the page. */
function reveal(button) {
  const row = button.parentElement.parentElement;
  row.scrollLeft += button.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - button.offsetWidth) / 2;
}

/**
 * A row of buttons where one is on. `options` is a list of [value, label].
 * Returns a function that marks the current value without calling `pick`.
 */
export function choices(host, options, pick) {
  const buttons = options.map(([value, label]) => {
    const button = el('button', { type: 'button', 'aria-pressed': 'false' }, label);
    button.addEventListener('click', () => pick(value));
    host.append(button);
    return [value, button];
  });
  return (current) => {
    for (const [value, button] of buttons) {
      const on = value === current;
      if (on && button.getAttribute('aria-pressed') === 'false') reveal(button);
      button.setAttribute('aria-pressed', String(on));
    }
  };
}

/** Color the part of a range input that is behind the thumb. */
export function fill(input) {
  const { min, max, value } = input;
  input.style.setProperty('--fill', `${((value - min) / (max - min)) * 100}%`);
}

/**
 * Pointer dragging that works the same for mouse, pen and touch.
 * `start` may return false to refuse. `end` always runs once after a start.
 */
export function draggable(node, { start, move, end }) {
  let active = null;
  node.addEventListener('pointerdown', (event) => {
    if (active !== null || event.button !== 0 || start(event) === false) return;
    active = event.pointerId;
    node.setPointerCapture(active);
  });
  node.addEventListener('pointermove', (event) => {
    if (event.pointerId === active) move(event);
  });
  const finish = (event) => {
    if (event.pointerId !== active) return;
    active = null;
    end?.(event);
  };
  node.addEventListener('pointerup', finish);
  node.addEventListener('pointercancel', finish);
}
