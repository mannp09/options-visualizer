// Turning the scene by hand. Vertical swipes still scroll the page, and the wheel
// only zooms with Ctrl held (which is also what a trackpad pinch sends).

const RADIANS_PER_PIXEL = 0.0055;
const TAP = 6; // pixels a finger may wander and still count as a tap

/** `tap` runs for a click that did not turn the scene. */
export function orbit(canvas, stage, { tap, turned }) {
  const fingers = new Map();
  let travelled = 0;
  let pinch = 0;
  const gap = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const act = (change) => {
    change();
    stage.request();
    turned();
  };

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    if (!fingers.size) travelled = 0;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    if (fingers.size === 2) pinch = gap();
  });
  canvas.addEventListener('pointermove', (event) => {
    const last = fingers.get(event.pointerId);
    if (!last) return;
    const [dx, dy] = [event.clientX - last.x, event.clientY - last.y];
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    travelled += Math.hypot(dx, dy);
    if (fingers.size === 2) {
      const next = gap();
      act(() => stage.view.zoom(next / pinch));
      pinch = next;
    } else if (travelled > TAP) {
      act(() => stage.view.swing(-dx * RADIANS_PER_PIXEL, dy * RADIANS_PER_PIXEL));
    }
  });
  const lift = (event) => {
    if (!fingers.delete(event.pointerId)) return;
    if (event.type === 'pointerup' && travelled <= TAP && !fingers.size) tap(event);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    act(() => stage.view.zoom(Math.exp(-event.deltaY * 0.004)));
  }, { passive: false });
  canvas.addEventListener('keydown', (event) => {
    const moves = {
      ArrowLeft: () => stage.view.swing(-0.12, 0),
      ArrowRight: () => stage.view.swing(0.12, 0),
      ArrowUp: () => stage.view.swing(0, 0.1),
      ArrowDown: () => stage.view.swing(0, -0.1),
      '+': () => stage.view.zoom(1.15),
      '=': () => stage.view.zoom(1.15),
      '-': () => stage.view.zoom(1 / 1.15),
    };
    if (!moves[event.key] || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    act(moves[event.key]);
  });
}
