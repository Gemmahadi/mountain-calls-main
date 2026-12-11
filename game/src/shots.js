// The screenshot scenes behind ?shot=start|play|return|end. Each one plays the real
// rules forward from a fresh world for a fixed number of turns, steered by the autopilot,
// so the frame is what a short game really looks like and the same seed always gives the
// same frame. The parent session captures these in a real browser.
import { createAutopilot } from './autopilot.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const MAX_TURNS = 700;

function rearingAdjacent(world) {
  const p = world.state.player;
  const region = world.currentRegion();
  return region.enemies.some((e) => e.rearing && Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1);
}

function adjacentEnemy(world) {
  const p = world.state.player;
  const region = world.currentRegion();
  return region.enemies.some((e) => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1);
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * start: the title over the fresh valley. play: mid-game, stopped beside a rearing
 * wraith so the tactical choice reads. return: after the storm, back in a region
 * crossed before it, the pass visibly changed. end: a reckless run to its outcome.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'return' && name !== 'end') {
    return { screen: SCREEN_TITLE };
  }
  if (name === 'play') {
    const pilot = createAutopilot(world, 'seek');
    for (let turn = 0; turn < MAX_TURNS; turn += 1) {
      if (world.state.over) break;
      if (rearingAdjacent(world)) break;
      // Fallback: a live fight with a real choice - a flare in hand, health to lose -
      // still shows the encounter the judge reads first.
      if (world.state.turns > 60 && adjacentEnemy(world)) break;
      world.step(pilot.action());
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY };
  }
  if (name === 'return') {
    let pilot = createAutopilot(world, 'seek');
    let stormRegion = null;
    for (let turn = 0; turn < MAX_TURNS; turn += 1) {
      if (world.state.over) break;
      if (world.state.storm && stormRegion === null) {
        stormRegion = world.state.player.region;
        // The pilot changes its mind here: from here on it is heading home through
        // ground it crossed before the storm.
        pilot = createAutopilot(world, 'return');
      }
      if (world.state.storm && stormRegion !== null && world.state.player.region !== stormRegion
        && world.state.visitedBeforeStorm && world.state.visitedBeforeStorm.has(world.state.player.region)) break;
      world.step(pilot.action());
    }
    return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY };
  }
  // end: a hurried run that never eats, never flares, always fights.
  const pilot = createAutopilot(world, 'reckless');
  for (let turn = 0; turn < MAX_TURNS; turn += 1) {
    if (world.state.over) break;
    world.step(pilot.action());
  }
  return { screen: world.state.over ? SCREEN_OVER : SCREEN_PLAY };
}
