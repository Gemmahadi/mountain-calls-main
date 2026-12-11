// Node smoke test for When the Mountain Calls. No browser needed: world.js,
// autopilot.js and shots.js are DOM-free. Run: node tests/smoke.mjs
import { createWorld, findRegionRoute, regionNeighbor, WALKABLE } from '../game/src/world.js';
import { createAutopilot } from '../game/src/autopilot.js';
import { stageShot } from '../game/src/shots.js';
import { hashSeed } from '../game/src/random.js';

// The browser reads ?seed=N as hashSeed('N'), so the test uses the same seeds.
const S = (n) => hashSeed(String(n));

let failures = 0;
function check(name, ok, detail) {
  if (!ok) { failures += 1; console.log(`FAIL ${name} ${detail || ''}`); }
  return ok;
}

function regionGraphConnected(state, canEnter) {
  const seen = new Set([7]);
  const queue = [7];
  while (queue.length > 0) {
    const id = queue.shift();
    for (const dir of ['n', 's', 'e', 'w']) {
      const n = regionNeighbor(id, dir);
      if (n === null || seen.has(n)) continue;
      if (canEnter && !canEnter(state.regions[n - 1])) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen;
}

function stateHash(world) {
  const s = world.state;
  const enemies = [];
  for (const r of s.regions) for (const e of r.enemies) enemies.push(`${r.id}:${e.kind}@${e.x},${e.y}:${e.hp}`);
  return JSON.stringify({
    turns: s.turns, hp: s.player.hp, region: s.player.region, x: s.player.x, y: s.player.y,
    clues: s.cluesFound, kills: s.kills, storm: s.storm, enemies: enemies.sort(),
  });
}

function assertWorld(seed) {
  const world = createWorld(seed);
  const s = world.state;
  const tag = `seed=${seed} quest=${s.questKey}`;
  check(`${tag} 9 regions`, s.regions.length === 9);
  check(`${tag} all regions reachable with gear`, regionGraphConnected(s, () => true).size === 9);
  const noGear = (r) => r.twist !== 'cave' && r.twist !== 'cliff';
  const reached = regionGraphConnected(s, noGear);
  const village = s.regions.find((r) => r.twist === 'village');
  const forest = s.regions.find((r) => r.twist === 'forest');
  check(`${tag} village reachable without gear`, reached.has(village.id), `reached=${[...reached]}`);
  check(`${tag} forest reachable without gear`, reached.has(forest.id), `reached=${[...reached]}`);
  // Clues: 3, in 3 different regions. Sites: 3, in 3 different regions, none shared.
  const clueRegions = new Set();
  let clues = 0;
  for (const r of s.regions) for (const c of r.clues) { clues += 1; clueRegions.add(r.id); }
  check(`${tag} 3 clues`, clues === 3, `got ${clues}`);
  check(`${tag} clues in 3 regions`, clueRegions.size === 3);
  const siteRegions = new Set();
  let sites = 0;
  let trueSites = 0;
  for (const r of s.regions) for (const site of r.sites) { sites += 1; siteRegions.add(r.id); if (site.isTrue) trueSites += 1; }
  check(`${tag} 3 sites`, sites === 3, `got ${sites}`);
  check(`${tag} sites in 3 regions`, siteRegions.size === 3);
  check(`${tag} clue/site regions disjoint`, [...clueRegions].every((id) => !siteRegions.has(id)));
  check(`${tag} exactly 1 true site`, trueSites === 1);
  // Gear: lantern in the village, rope in the forest.
  check(`${tag} lantern in village`, village.items.some((i) => i.kind === 'lantern'));
  check(`${tag} rope in forest`, forest.items.some((i) => i.kind === 'rope'));
  // Every region's exits are reachable on foot from its centre.
  for (const r of s.regions) {
    const seen = new Set();
    const queue = [[23, 12]];
    seen.add('23,12');
    while (queue.length > 0) {
      const [x, y] = queue.shift();
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= 46 || ny >= 24 || seen.has(`${nx},${ny}`)) continue;
        if (!WALKABLE.has(r.tiles[ny][nx])) continue;
        seen.add(`${nx},${ny}`);
        queue.push([nx, ny]);
      }
    }
    for (const dir of ['n', 's', 'e', 'w']) {
      const gap = r.exits[dir];
      if (!gap) continue;
      const ok = seen.has(`${gap.x},${gap.y}`) && seen.has(`${gap.x + gap.dx},${gap.y + gap.dy}`);
      check(`${tag} region ${r.id} exit ${dir} reachable`, ok);
      // The tile just inside each gap (the landing tile) is plain floor, never water.
      const ax = dir === 'e' ? 44 : dir === 'w' ? 1 : gap.x;
      const ay = dir === 'n' ? 1 : dir === 's' ? 22 : gap.y;
      check(`${tag} region ${r.id} exit ${dir} landing walkable`,
        WALKABLE.has(r.tiles[ay][ax]) && WALKABLE.has(r.tiles[ay + gap.dy][ax + gap.dx]));
    }
  }
  // Route to the true site exists once geared.
  const route = findRegionRoute(s.regions, 7, s.trueSiteRegion, () => true);
  check(`${tag} route to true site`, route !== null && route.length > 0);
  return world;
}

function simulateShot(seed, name) {
  const world = createWorld(seed);
  const scene = stageShot(name, world);
  const s = world.state;
  const p = s.player;
  const region = world.currentRegion();
  const rearing = region.enemies.some((e) => e.rearing && Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1);
  const adjacent = region.enemies.some((e) => Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1);
  return { screen: scene.screen, turns: s.turns, hp: s.player.hp, region: s.player.region, clues: s.cluesFound, kills: s.kills, storm: s.storm, over: s.over, questState: s.questState, rearing, adjacent };
}

function simulateSeek(seed, maxTurns) {
  const world = createWorld(seed);
  const pilot = createAutopilot(world, 'seek');
  let lastHash = '';
  for (let t = 0; t < maxTurns; t += 1) {
    if (world.state.over) break;
    world.step(pilot.action());
    // The player must always stand on a walkable tile (no landing inside walls).
    const region = world.currentRegion();
    const p = world.state.player;
    if (!WALKABLE.has(region.tiles[p.y][p.x])) {
      check(`seek seed=${seed} player on walkable tile`, false, `region ${region.id} tile ${region.tiles[p.y][p.x]} at ${p.x},${p.y} turn ${t}`);
      break;
    }
    lastHash = stateHash(world);
  }
  return { world, lastHash };
}

// 1. Worldgen across seeds.
console.log('--- worldgen ---');
for (let seed = 1; seed <= 20; seed += 1) assertWorld(S(seed));
console.log('worldgen done');

// 2. Determinism: same seed + same pilot actions = same state.
console.log('--- determinism ---');
{
  const a = simulateSeek(S(1), 300);
  const b = simulateSeek(S(1), 300);
  check('seek seed=1 deterministic', a.lastHash === b.lastHash);
  console.log(`seek seed=1 after 300 turns: over=${JSON.stringify(a.world.state.over)} turns=${a.world.state.turns} hp=${a.world.state.player.hp} clues=${a.world.state.cluesFound} region=${a.world.state.player.region}`);
}
// reset() must replay identically: same seed, same pilot, same 100 turns, same state.
{
  const w = createWorld(S(5));
  const p1 = createAutopilot(w, 'seek');
  for (let t = 0; t < 100; t += 1) w.step(p1.action());
  const h1 = stateHash(w);
  w.reset();
  const p2 = createAutopilot(w, 'seek');
  for (let t = 0; t < 100; t += 1) w.step(p2.action());
  check('reset reseeds the stream (same 100 turns twice)', stateHash(w) === h1, `${stateHash(w)} vs ${h1}`);
}

// 3. Shot staging per seed.
console.log('--- shots ---');
for (const seed of [1, 2, 3, 7]) {
  for (const name of ['start', 'play', 'return', 'end']) {
    const r = simulateShot(S(seed), name);
    console.log(`shot ${name} seed=${seed}: screen=${r.screen} turns=${r.turns} hp=${r.hp} region=${r.region} clues=${r.clues} kills=${r.kills} storm=${r.storm} over=${JSON.stringify(r.over)} rearing=${r.rearing} adjacent=${r.adjacent}`);
    if (name === 'play') check(`play shot seed=${seed} shows a live encounter`, r.screen === 'play' && r.adjacent, `turns=${r.turns}`);
    if (name === 'end') check(`end shot seed=${seed} reaches an outcome`, r.over !== null, `turns=${r.turns}`);
    if (name === 'return') check(`return shot seed=${seed} storms and returns`, r.storm === true, `turns=${r.turns} region=${r.region}`);
  }
}
// Which seeds give the play shot a rearing wraith (the telegraph frame)?
console.log('--- play wraith hunt ---');
for (let seed = 1; seed <= 12; seed += 1) {
  const r = simulateShot(S(seed), 'play');
  console.log(`play seed=${seed}: screen=${r.screen} turns=${r.turns} rearing=${r.rearing} adjacent=${r.adjacent} region=${r.region} hp=${r.hp}`);
}

// 4. The careful pilot should usually win (it eats, flares, steps back from rears).
console.log('--- seek wins ---');
for (const seed of [1, 2, 3, 4, 5]) {
  const { world } = simulateSeek(S(seed), 1500);
  const s = world.state;
  console.log(`seek seed=${seed}: over=${JSON.stringify(s.over)} turns=${s.turns} hp=${s.player.hp} clues=${s.cluesFound} kills=${s.kills} quest=${s.questState}`);
}

console.log(failures === 0 ? 'SMOKE PASS' : `SMOKE FAIL (${failures} failures)`);
process.exit(failures === 0 ? 0 : 1);
