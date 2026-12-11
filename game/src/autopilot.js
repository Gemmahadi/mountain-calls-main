// A deterministic pilot that plays the real rules: it seeks clues, fetches gear before
// gates, tries sites, fights, and heads home. It never rolls dice, so the same seed
// always stages the same screenshot. Used by shots.js in the browser and by the node
// smoke test; it is not part of the game the player plays.
import { findPathInRegion, findRegionRoute, regionNeighbor, WALKABLE } from './world.js';

const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
const STEP_TILES = ['.', ',', '=', '^', '"'];

function manhattan(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

export function createAutopilot(world, mode) {
  const state = world.state;
  let plan = null; // { route: [regionIds], path: [[x,y],...], goal: string }

  function canEnter(region) {
    if (region.twist === 'cave' && !state.player.gear.lantern) return false;
    if (region.twist === 'cliff' && !state.player.gear.rope) return false;
    return true;
  }

  function gearRegionFor(blockedRegion) {
    if (blockedRegion.twist === 'cave') return state.regions.find((r) => r.twist === 'village').id;
    if (blockedRegion.twist === 'cliff') return state.regions.find((r) => r.twist === 'forest').id;
    return null;
  }

  function adjacentEnemy() {
    const p = state.player;
    const region = world.currentRegion();
    for (const e of region.enemies) {
      if (Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1) return e;
    }
    return null;
  }

  function adjacentActionable() {
    const p = state.player;
    const region = world.currentRegion();
    const near = (x, y) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= 1;
    if (region.npc && near(region.npc.x, region.npc.y) && !region.npc.talked) return 'interact';
    for (const site of region.sites) if (!site.tried && near(site.x, site.y)) return 'interact';
    if (region.altar && near(region.altar.x, region.altar.y) && state.questKey === 'relic' && p.relic) return 'interact';
    return null;
  }

  function nearestWolf() {
    const p = state.player;
    const region = world.currentRegion();
    let best = null;
    let bestDist = 4;
    for (const e of region.enemies) {
      if (e.kind !== 'wolf' || e.scared > 0) continue;
      const d = manhattan(e.x, e.y, p.x, p.y);
      if (d < bestDist) { best = e; bestDist = d; }
    }
    return best;
  }

  // Pick the next objective: { regionId, goal: fn(x,y)->bool, label }.
  function chooseObjective() {
    const p = state.player;
    // Gear first when a gate stands between us and the goal.
    const uncollectedClue = [];
    for (const r of state.regions) for (const c of r.clues) if (!c.found) uncollectedClue.push({ regionId: r.id, x: c.x, y: c.y });
    const untriedSite = [];
    for (const r of state.regions) for (const s of r.sites) if (!s.tried) untriedSite.push({ regionId: r.id, x: s.x, y: s.y });
    const gear = [];
    for (const r of state.regions) for (const item of r.items) {
      if (item.kind === 'lantern' && !p.gear.lantern) gear.push({ regionId: r.id, x: item.x, y: item.y, kind: 'lantern' });
      if (item.kind === 'rope' && !p.gear.rope) gear.push({ regionId: r.id, x: item.x, y: item.y, kind: 'rope' });
    }
    const targets = [];
    if (mode === 'return') {
      // Head for the nearest region crossed before the storm, other than the one
      // the storm caught us in: the way back must read as changed ground.
      const home = [...(state.visitedBeforeStorm || [])].filter((id) => id !== state.stormRegion);
      for (const id of home) targets.push({ regionId: id, x: 23, y: 12, label: 'home' });
      if (targets.length === 0) targets.push({ regionId: 7, x: 23, y: 12, label: 'home' });
    } else if (state.regions.some((r) => r.enemies.some((e) => e.kind === 'beast'))) {
      // The beast is out of its lair: hunt it, nothing else matters now.
      for (const r of state.regions) for (const e of r.enemies) {
        if (e.kind === 'beast') targets.push({ regionId: r.id, x: e.x, y: e.y, label: 'beast' });
      }
    } else if (state.questState === 'carry') {
      targets.push({ regionId: 3, x: 23, y: 4, label: 'altar' });
    } else if (mode !== 'reckless' && p.hp <= 4 && p.region !== 7) {
      // Hurt and far from home: the valley is the only hospital on the pass.
      targets.push({ regionId: 7, x: 23, y: 12, label: 'heal' });
    } else {
      for (const c of uncollectedClue) targets.push({ regionId: c.regionId, x: c.x, y: c.y, label: 'clue' });
      // No blind guesses: a site is only tried once two clues point somewhere.
      // The reckless pilot guesses blind, which is how its run ends.
      if (state.cluesFound >= 2 || mode === 'reckless') {
        for (const s of untriedSite) targets.push({ regionId: s.regionId, x: s.x, y: s.y, label: 'site', adjacent: true });
      }
      for (const g of gear) targets.push({ regionId: g.regionId, x: g.x, y: g.y, label: 'gear' });
      // The Summit is worth one look; after that it is not a destination, only a road.
      if (!state.regions[2].visited) targets.push({ regionId: 3, x: 23, y: 4, label: 'peak' });
    }
    // Nothing left to chase (every clue read, every site tried, gear in hand): the
    // run is over or the beast is out, so head for the Summit rather than idling.
    if (targets.length === 0) targets.push({ regionId: 3, x: 23, y: 4, label: 'peak' });
    // Cheapest reachable target first; a gated route detours to its gear.
    let best = null;
    for (let t of targets) {
      let route = findRegionRoute(state.regions, p.region, t.regionId, canEnter);
      let detour = null;
      if (!route) {
        // Find which gated region blocks the way (walk the un-gated graph).
        const blocked = findRegionRoute(state.regions, p.region, t.regionId, () => true);
        const gate = blocked && blocked.find((id) => !canEnter(state.regions[id - 1]));
        if (gate) detour = gearRegionFor(state.regions[gate - 1]);
        if (!detour) continue;
        route = findRegionRoute(state.regions, p.region, detour, canEnter);
        if (!route) continue;
        const gearTarget = gear.find((g) => g.regionId === detour);
        if (!gearTarget) continue;
        t = { regionId: detour, x: gearTarget.x, y: gearTarget.y, label: 'gear' };
      }
      const cost = route.length * 100
        + route.filter((id) => state.regions[id - 1].twist === 'snow').length * 150
        + manhattan(p.x, p.y, t.x, t.y);
      if (!best || cost < best.cost) best = { ...t, route, cost };
    }
    return best;
  }

  function replan() {
    const objective = chooseObjective();
    if (!objective) { plan = null; return; }
    plan = { route: objective.route.slice(1), goal: objective, path: null };
  }

  function nextStep() {
    const p = state.player;
    if (!plan) replan();
    if (!plan) return { type: 'wait' };
    const goal = plan.goal;
    if (p.region === goal.regionId) {
      // In the goal region: walk to the goal tile (or beside it for a site).
      const region = world.currentRegion();
      const isGoal = goal.adjacent
        ? (x, y) => Math.max(Math.abs(x - goal.x), Math.abs(y - goal.y)) <= 1
        : (x, y) => x === goal.x && y === goal.y;
      if (isGoal(p.x, p.y)) {
        plan = null;
        return { type: 'wait' };
      }
      if (!plan.path) plan.path = findPathInRegion(region, p.x, p.y, isGoal);
      if (!plan.path || plan.path.length === 0) { plan = null; return { type: 'wait' }; }
      const [nx, ny] = plan.path[0];
      // The player was pushed (the river) or the ground changed (the storm): redraw
      // the path from where we actually stand instead of marching in place.
      if (Math.abs(nx - p.x) + Math.abs(ny - p.y) !== 1 || !WALKABLE.has(region.tiles[ny][nx])) {
        plan.path = null;
        return { type: 'wait' };
      }
      plan.path = plan.path.slice(1);
      return { type: 'move', dx: nx - p.x, dy: ny - p.y };
    }
    // We crossed into the next region on the route: drop it and aim at the one after.
    if (plan.route[0] === p.region) plan.route = plan.route.slice(1);
    if (plan.route.length === 0) { plan = null; return { type: 'wait' }; }
    // Head for the next region on the route, through its exit gap.
    const nextRegionId = plan.route[0];
    const region = world.currentRegion();
    const dir = DIRS.find(([dx, dy]) => {
      const n = regionNeighbor(region.id, dx === 1 ? 'e' : dx === -1 ? 'w' : dy === 1 ? 's' : 'n');
      return n === nextRegionId;
    });
    if (!dir) { plan = null; return { type: 'wait' }; }
    const key = dir[0] === 1 ? 'e' : dir[0] === -1 ? 'w' : dir[1] === 1 ? 's' : 'n';
    const gap = region.exits[key];
    if (!gap) { plan = null; return { type: 'wait' }; }
    const isGoal = (x, y) => (x === gap.x && y === gap.y) || (x === gap.x + gap.dx && y === gap.y + gap.dy);
    if (isGoal(p.x, p.y)) { plan = null; return { type: 'wait' }; }
    if (!plan.path) plan.path = findPathInRegion(region, p.x, p.y, isGoal);
    if (!plan.path || plan.path.length === 0) { plan = null; return { type: 'wait' }; }
    const [nx, ny] = plan.path[0];
    if (Math.abs(nx - p.x) + Math.abs(ny - p.y) !== 1 || !WALKABLE.has(region.tiles[ny][nx])) {
      plan.path = null;
      return { type: 'wait' };
    }
    plan.path = plan.path.slice(1);
    return { type: 'move', dx: nx - p.x, dy: ny - p.y };
  }

  function stepAwayFrom(enemy) {
    const p = state.player;
    const region = world.currentRegion();
    let best = null;
    let bestDist = Math.abs(enemy.x - p.x) + Math.abs(enemy.y - p.y);
    for (const [dx, dy] of DIRS) {
      const nx = p.x + dx;
      const ny = p.y + dy;
      if (nx <= 0 || ny <= 0 || nx >= 46 - 1 || ny >= 24 - 1) continue;
      if (!STEP_TILES.includes(region.tiles[ny][nx])) continue;
      if (region.enemies.some((e) => e.x === nx && e.y === ny)) continue;
      const d = Math.abs(enemy.x - nx) + Math.abs(enemy.y - ny);
      if (d > bestDist) { best = [dx, dy]; bestDist = d; }
    }
    return best;
  }

  /** One autopilot turn. Returns the action to feed to world.step(). */
  function action() {
    const p = state.player;
    if (state.over) return { type: 'wait' };
    // Eat before anything else when hurt: a ration spent before a fight is a fight won.
    if (mode !== 'reckless' && p.hp <= 3 && p.rations > 0) return { type: 'ration' };
    const enemy = adjacentEnemy();
    if (enemy) {
      // Hurt and cornered by a wolf with a flare in hand: scare it, don't trade blows.
      // Without a flare the pilot still fights: two blows kill a wolf, and one hit back
      // is survivable at 2 HP, while stepping away just kites forever.
      if (enemy.kind === 'wolf' && mode !== 'reckless' && p.hp <= 2 && p.flares > 0) return { type: 'flare' };
      // The beast is only the fight when it is the quest; otherwise it is a wall
      // with teeth, and the careful pilot walks around it.
      if (enemy.kind === 'beast' && state.questKey !== 'beast' && mode !== 'reckless') {
        const away = stepAwayFrom(enemy);
        if (away) return { type: 'move', dx: away[0], dy: away[1] };
      }
      // A rearing wraith is the game's real choice: strike only if the blow kills,
      // otherwise step back out of the crushing blow.
      if (enemy.kind === 'wraith' && enemy.rearing && mode !== 'reckless' && enemy.hp > 2) {
        const away = stepAwayFrom(enemy);
        if (away) return { type: 'move', dx: away[0], dy: away[1] };
      }
      return { type: 'move', dx: enemy.x - p.x, dy: enemy.y - p.y };
    }
    // A beast closing in is fled, not fought, unless it is the quest.
    if (mode !== 'reckless' && state.questKey !== 'beast') {
      const beast = world.currentRegion().enemies.find((e) => e.kind === 'beast' && Math.abs(e.x - p.x) + Math.abs(e.y - p.y) <= 3);
      if (beast) {
        const away = stepAwayFrom(beast);
        if (away) return { type: 'move', dx: away[0], dy: away[1] };
      }
    }
    const act = adjacentActionable();
    if (act) return { type: 'interact' };
    if (mode !== 'reckless') {
      if (p.hp <= 5 && p.flares > 0 && nearestWolf()) return { type: 'flare' };
      // The valley mends: rest here until the cold stops mattering.
      if (p.region === 7 && p.hp < 8) return { type: 'wait' };
    }
    return nextStep();
  }

  return { action };
}
