// input.js — translate raw mouse/keyboard events into board intents.
// main.js owns the rules; this module only knows about pixels and keys.

import { COLS, ROWS, TILE } from './board.js';

export function tileFromEvent(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((event.clientX - rect.left) / rect.width) * COLS);
  const y = Math.floor(((event.clientY - rect.top) / rect.height) * ROWS);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}

export const KEY_ACTIONS = {
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  ArrowUp: 'up', w: 'up', W: 'up',
  ArrowDown: 'down', s: 'down', S: 'down',
  Enter: 'confirm',
  Escape: 'cancel',
  Tab: 'next',
  ' ': 'endTurn',
};

export function bindInput(canvas, handlers) {
  canvas.addEventListener('mousemove', (e) => {
    const tile = tileFromEvent(canvas, e);
    if (tile) handlers.onHover(tile);
  });
  canvas.addEventListener('click', (e) => {
    const tile = tileFromEvent(canvas, e);
    if (tile) handlers.onClick(tile);
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    handlers.onCancel();
  });
  window.addEventListener('keydown', (e) => {
    const action = KEY_ACTIONS[e.key];
    if (!action) return;
    e.preventDefault();
    handlers.onKey(action);
  });
}

export { TILE };
