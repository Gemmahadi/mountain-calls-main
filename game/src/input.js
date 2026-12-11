// Keyboard input for a turn-based roguelike. Every keypress is one turn, queued in order
// (holding a key repeats into the queue, capped so a stuck key cannot flood the game).
// One-shot presses are queued as turn actions too, so nothing is lost between frames.
export const TURN_MOVE = 'move';
export const TURN_INTERACT = 'interact';
export const TURN_FLARE = 'flare';
export const TURN_RATION = 'ration';
export const TURN_WAIT = 'wait';
export const TURN_CONFIRM = 'confirm';
export const TURN_PAUSE = 'pause';
export const TURN_RESTART = 'restart';
export const TURN_NEW_SEED = 'newseed';

const MOVES = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

const QUEUE_MAX = 8;

export function createInput() {
  const queue = [];

  function push(action) {
    if (queue.length < QUEUE_MAX) queue.push(action);
  }

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const move = MOVES[event.code];
    if (move) {
      push({ type: TURN_MOVE, dx: move[0], dy: move[1] });
      event.preventDefault();
      return;
    }
    switch (event.code) {
      case 'KeyF': push({ type: TURN_INTERACT }); break;
      case 'KeyG': push({ type: TURN_FLARE }); break;
      case 'KeyE': push({ type: TURN_RATION }); break;
      case 'Period': push({ type: TURN_WAIT }); break;
      case 'Space': push({ type: TURN_WAIT }); break;
      case 'Enter': push({ type: TURN_CONFIRM }); break;
      case 'KeyP': push({ type: TURN_PAUSE }); break;
      case 'Escape': push({ type: TURN_PAUSE }); break;
      case 'KeyR': push({ type: TURN_RESTART }); break;
      case 'KeyN': push({ type: TURN_NEW_SEED }); break;
      default: return;
    }
    event.preventDefault();
  });
  window.addEventListener('blur', () => {
    queue.length = 0;
  });

  return {
    /** The next queued turn action, or null. */
    takeTurn() {
      return queue.length > 0 ? queue.shift() : null;
    },
    /** True when a turn action is waiting. */
    hasTurn() {
      return queue.length > 0;
    },
  };
}
