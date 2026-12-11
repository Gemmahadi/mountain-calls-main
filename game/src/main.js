// Boot and the one loop: the game is turn-based, one keypress one turn, so the loop
// drains at most one queued turn every TURN_MS and paints every frame. The game moves
// between four screens: title, play, paused and game over.
//
// ?seed=N fixes the mountain. ?shot=start|play|return|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.
import { TURN_MS } from './config.js';
import { hashSeed } from './random.js';
import { createWorld } from './world.js';
import { createInput, TURN_CONFIRM, TURN_FLARE, TURN_INTERACT, TURN_MOVE, TURN_NEW_SEED, TURN_PAUSE, TURN_RATION, TURN_RESTART, TURN_WAIT } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = params.get('seed');
const seed = seedParam !== null && seedParam !== '' ? hashSeed(seedParam) : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
let world = createWorld(seed);
const renderer = createRenderer(canvas);

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, world);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput();
  let screen = SCREEN_TITLE;
  let lastTurn = 0;

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    screen = SCREEN_PLAY;
    announce(`Playing. Quest: ${world.state.quest.name}.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    const over = world.state.over;
    announce(over.won ? `Victory. ${world.state.quest.winLine}` : `The mountain keeps you. Felled by ${over.cause}.`);
  }

  function takeTurn(now) {
    if (now - lastTurn < TURN_MS) return;
    const action = input.takeTurn();
    if (!action) return;
    lastTurn = now;
    if (screen === SCREEN_TITLE) {
      if (action.type === TURN_CONFIRM || action.type === TURN_WAIT) startGame();
      else if (action.type === TURN_NEW_SEED) { world = createWorld(Math.floor(Math.random() * 4294967296)); }
      return;
    }
    if (screen === SCREEN_OVER) {
      if (action.type === TURN_CONFIRM || action.type === TURN_RESTART) startGame();
      else if (action.type === TURN_NEW_SEED) { world = createWorld(Math.floor(Math.random() * 4294967296)); screen = SCREEN_TITLE; }
      return;
    }
    if (action.type === TURN_PAUSE) {
      if (screen === SCREEN_PLAY) { screen = SCREEN_PAUSED; announce('Paused.'); }
      else if (screen === SCREEN_PAUSED) { screen = SCREEN_PLAY; announce('Playing.'); }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (action.type === TURN_MOVE) world.step({ type: 'move', dx: action.dx, dy: action.dy });
    else if (action.type === TURN_INTERACT) world.step({ type: 'interact' });
    else if (action.type === TURN_FLARE) world.step({ type: 'flare' });
    else if (action.type === TURN_RATION) world.step({ type: 'ration' });
    else if (action.type === TURN_WAIT) world.step({ type: 'wait' });
    if (world.state.over) endGame();
    else {
      const last = world.state.log[world.state.log.length - 1];
      if (last) announce(last.text);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    takeTurn(now);
    renderer.draw(world.state, screen, world);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('When the Mountain Calls. Press Enter to climb.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
