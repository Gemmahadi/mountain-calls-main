// The game's rules and state, with no drawing and no browser in it: the seeded mountain
// pass of nine regions, the one quest per seed with its three-clue chain, gear that gates
// danger, turn-based movement and combat, the storm that changes the pass on the way back,
// and death or victory ending the run. step() advances one turn and the caller reads state.
import { ENEMY, MAP, PLAYER, PLAYER_DAMAGE, SIGHT, SNOW_TICKS, SNOW_TICKS_STORM } from './config.js';
import { createRandom, seedCode } from './random.js';

const W = MAP.cols;
const H = MAP.rows;

export const TILE = {
  ROCK: '#', FLOOR: '.', GRASS: ',', WATER: '~', BRIDGE: '=',
  TREE: 'T', SNOW: '^', SCRUB: '"', HUT: 'H', ALTAR: 'A',
};

export const WALKABLE = new Set([TILE.FLOOR, TILE.GRASS, TILE.BRIDGE, TILE.SNOW, TILE.SCRUB]);

export const QUESTS = {
  relic: {
    name: 'Recover the Sun Idol',
    siteKind: 'cairn', siteName: 'stone cairn',
    brief: 'Find the Sun Idol in its cairn, then carry it to the Summit shrine.',
    winLine: 'The Idol catches the first sun. The mountain lets you go.',
  },
  curse: {
    name: 'Break the Grey Curse',
    siteKind: 'shrine', siteName: 'cursed shrine',
    brief: 'Find the true shrine and break the curse upon this pass.',
    winLine: 'The grey lifts off the stones like smoke. The mountain lets you go.',
  },
  beast: {
    name: 'Drive Out the Ridge Beast',
    siteKind: 'lair', siteName: 'beast lair',
    brief: 'Find the true lair and slay the ridge beast that hunts the pass.',
    winLine: 'The beast falls. The pass is quiet again. The mountain lets you go.',
  },
};

export const TWISTS = {
  valley: { name: 'Low Valley', flavor: 'Safe ground. The valley heals the weary.' },
  forest: { name: 'Pinewood', flavor: 'Thick pines close in. You can barely see ahead.' },
  river: { name: 'Whitewater', flavor: 'A fast river cuts the ground. Mind the bridge.' },
  cave: { name: 'Hollow Dark', flavor: 'Darkness swallows the cave mouth. Bring a lantern.' },
  cliff: { name: 'Sheer Cliff', flavor: 'A sheer face. No rope, no way up.' },
  snow: { name: 'Snowfield', flavor: 'The cold bites. Do not linger.' },
  village: { name: 'Hearth Village', flavor: 'Smoke, warm doors, and an elder who knows things.' },
  ruins: { name: 'Old Ruins', flavor: 'Broken pillars. Someone carved words here once.' },
  peak: { name: 'The Summit', flavor: 'The top of the world. The mountain is listening.' },
};

const TWIST_POOL = ['forest', 'river', 'cave', 'cliff', 'snow', 'village', 'ruins'];
const REGION_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const START_REGION = 7;
const PEAK_REGION = 3;

const DIRS = [
  { key: 'n', dx: 0, dy: -1, opposite: 's' },
  { key: 's', dx: 0, dy: 1, opposite: 'n' },
  { key: 'e', dx: 1, dy: 0, opposite: 'w' },
  { key: 'w', dx: -1, dy: 0, opposite: 'e' },
];

function regionRow(id) { return Math.floor((id - 1) / 3); }
function regionCol(id) { return (id - 1) % 3; }

export function regionNeighbor(id, dirKey) {
  const row = regionRow(id);
  const col = regionCol(id);
  if (dirKey === 'n' && row > 0) return id - 3;
  if (dirKey === 's' && row < 2) return id + 3;
  if (dirKey === 'e' && col < 2) return id + 1;
  if (dirKey === 'w' && col > 0) return id - 1;
  return null;
}

function dirWord(dr, dc) {
  if (dr === 0 && dc === 0) return 'RIGHT HERE';
  const ns = dr < 0 ? 'NORTH' : dr > 0 ? 'SOUTH' : '';
  const ew = dc < 0 ? 'WEST' : dc > 0 ? 'EAST' : '';
  return (ns + (ns && ew ? '-' : '') + ew) || 'HERE';
}

function clueText(kind, bearing, distance) {
  if (kind === 'tracks') return `Clawed tracks, fresh, drag ${bearing} - ${distance} ridge${distance === 1 ? '' : 's'} away.`;
  if (kind === 'inscription') return `The old stone reads: "What you seek lies ${bearing}, where the mountain breathes."`;
  return `The wind carries a low hum from the ${bearing}. Something waits ${distance} ridge${distance === 1 ? '' : 's'} off.`;
}

function shuffled(random, list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const t = copy[i]; copy[i] = copy[j]; copy[j] = t;
  }
  return copy;
}

function pickN(random, list, n) {
  return shuffled(random, list).slice(0, n);
}

// ---- map building ----

function blankTiles(fill) {
  const tiles = [];
  for (let y = 0; y < H; y += 1) tiles.push(new Array(W).fill(fill));
  return tiles;
}

function carveCorridor(tiles, x0, y0, x1, y1, fill) {
  let x = x0;
  let y = y0;
  while (x !== x1) { tiles[y][x] = fill; x += x1 > x ? 1 : -1; }
  while (y !== y1) { tiles[y][x] = fill; y += y1 > y ? 1 : -1; }
  tiles[y][x] = fill;
}

function bfsReachable(region, sx, sy) {
  const seen = new Set([`${sx},${sy}`]);
  const queue = [[sx, sy]];
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      if (!WALKABLE.has(region.tiles[ny][nx])) continue;
      seen.add(key);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

function ensureConnected(region) {
  const cx = Math.floor(W / 2);
  const cy = Math.floor(H / 2);
  region.tiles[cy][cx] = TILE.FLOOR;
  const fill = region.twist === 'valley' ? TILE.GRASS : TILE.FLOOR;
  for (const dir of DIRS) {
    const gap = region.exits[dir.key];
    if (!gap) continue;
    const reached = bfsReachable(region, cx, cy);
    if (reached.has(`${gap.x},${gap.y}`) && reached.has(`${gap.x + gap.dx},${gap.y + gap.dy}`)) continue;
    carveCorridor(region.tiles, cx, cy, gap.x, gap.y, fill);
    carveCorridor(region.tiles, cx, cy, gap.x + gap.dx, gap.y + gap.dy, fill);
  }
}

function buildRegion(id, twist, random, edgeOffsets) {
  const base = twist === 'valley' ? TILE.GRASS : TILE.FLOOR;
  const tiles = blankTiles(base);
  // Border rock, then exit gaps on shared edges (offset shared with the neighbour).
  for (let x = 0; x < W; x += 1) { tiles[0][x] = TILE.ROCK; tiles[H - 1][x] = TILE.ROCK; }
  for (let y = 0; y < H; y += 1) { tiles[y][0] = TILE.ROCK; tiles[y][W - 1] = TILE.ROCK; }
  const exits = {};
  for (const dir of DIRS) {
    const neighbour = regionNeighbor(id, dir.key);
    if (neighbour === null) continue;
    const edgeKey = [Math.min(id, neighbour), Math.max(id, neighbour)].join('-');
    const off = edgeOffsets[edgeKey];
    let x;
    let y;
    let dx = 0;
    let dy = 0;
    if (dir.key === 'n') { x = off; y = 0; dx = 1; }
    else if (dir.key === 's') { x = off; y = H - 1; dx = 1; }
    else if (dir.key === 'e') { x = W - 1; y = off; dy = 1; }
    else { x = 0; y = off; dy = 1; }
    tiles[y][x] = TILE.BRIDGE;
    tiles[y + dy][x + dx] = TILE.BRIDGE;
    exits[dir.key] = { x, y, dx, dy };
  }
  const region = { id, twist, name: TWISTS[twist].name, tiles, exits, enemies: [], items: [], clues: [], sites: [], npc: null, seen: new Set(), visited: false };

  function scatter(char, count) {
    for (let n = 0; n < count; n += 1) {
      const x = 2 + Math.floor(random() * (W - 4));
      const y = 2 + Math.floor(random() * (H - 4));
      if (tiles[y][x] === base) tiles[y][x] = char;
    }
  }
  if (twist === 'valley') { scatter(TILE.TREE, 8); scatter(TILE.SCRUB, 10); }
  if (twist === 'forest') { scatter(TILE.TREE, 90); scatter(TILE.SCRUB, 12); }
  if (twist === 'cave') { scatter(TILE.ROCK, 60); }
  if (twist === 'cliff') { scatter(TILE.ROCK, 110); scatter(TILE.SNOW, 10); }
  if (twist === 'snow') { scatter(TILE.SNOW, 70); scatter(TILE.ROCK, 8); }
  if (twist === 'ruins') { scatter(TILE.ROCK, 40); scatter(TILE.SCRUB, 14); }
  if (twist === 'peak') { scatter(TILE.SNOW, 40); scatter(TILE.ROCK, 10); }
  if (twist === 'river') {
    const rx = 12 + Math.floor(random() * 18);
    const by = 4 + Math.floor(random() * (H - 8));
    region.river = { x: rx, bridgeY: by, flow: 's' };
    for (let y = 1; y < H - 1; y += 1) {
      if (y === by) continue;
      tiles[y][rx] = TILE.WATER;
      tiles[y][rx + 1] = TILE.WATER;
    }
    tiles[by][rx] = TILE.BRIDGE;
    tiles[by][rx + 1] = TILE.BRIDGE;
  }
  if (twist === 'village') {
    // Two huts of rock, placed clear of the centre and the exits.
    for (let hut = 0; hut < 2; hut += 1) {
      const hx = 5 + Math.floor(random() * (W - 12));
      const hy = 4 + Math.floor(random() * (H - 10));
      for (let yy = 0; yy < 2; yy += 1) for (let xx = 0; xx < 2; xx += 1) tiles[hy + yy][hx + xx] = TILE.HUT;
    }
  }
  ensureConnected(region);
  // Belt and braces on top of ensureConnected: the tile just inside every exit gap
  // is plain floor, so the player always lands on walkable ground - the river can
  // rise across an approach, and a hut or snowdrift can never seal a mouth.
  for (const dir of DIRS) {
    const gap = region.exits[dir.key];
    if (!gap) continue;
    const approach = { x: gap.x, y: gap.y };
    if (dir.key === 'n') approach.y = 1;
    else if (dir.key === 's') approach.y = H - 2;
    else if (dir.key === 'e') approach.x = W - 2;
    else approach.x = 1;
    region.tiles[gap.y][gap.x] = TILE.BRIDGE;
    region.tiles[gap.y + gap.dy][gap.x + gap.dx] = TILE.BRIDGE;
    region.tiles[approach.y][approach.x] = region.twist === 'valley' ? TILE.GRASS : TILE.FLOOR;
    region.tiles[approach.y + gap.dy][approach.x + gap.dx] = region.twist === 'valley' ? TILE.GRASS : TILE.FLOOR;
  }
  return region;
}

function randomFloorTile(region, random, avoid) {
  for (let tries = 0; tries < 200; tries += 1) {
    const x = 2 + Math.floor(random() * (W - 4));
    const y = 2 + Math.floor(random() * (H - 4));
    if (!WALKABLE.has(region.tiles[y][x])) continue;
    if (avoid && Math.abs(x - Math.floor(W / 2)) < 3 && Math.abs(y - Math.floor(H / 2)) < 3) continue;
    if (region.exits && Object.values(region.exits).some((g) => (g.x === x && g.y === y) || (g.x + g.dx === x && g.y + g.dy === y))) continue;
    if (region.items.some((i) => i.x === x && i.y === y)) continue;
    if (region.clues.some((c) => c.x === x && c.y === y)) continue;
    if (region.sites.some((s) => s.x === x && s.y === y)) continue;
    if (region.enemies.some((e) => e.x === x && e.y === y)) continue;
    if (region.npc && region.npc.x === x && region.npc.y === y) continue;
    return { x, y };
  }
  return { x: Math.floor(W / 2), y: Math.floor(H / 2) };
}

// ---- generation ----

function generate(seedInt) {
  const random = createRandom(seedInt);
  const questKey = ['relic', 'curse', 'beast'][Math.floor(random() * 3)];
  const quest = QUESTS[questKey];

  // Twist assignment: village (lantern) and forest (rope) must stay reachable from the
  // start without any gear, so no shuffle may seal them behind a gate. Re-roll if it does.
  let twists = {};
  let placed = null;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const order = shuffled(random, TWIST_POOL);
    const map = {};
    const slots = [1, 2, 4, 5, 6, 8, 9];
    for (let i = 0; i < slots.length; i += 1) map[slots[i]] = order[i];
    map[START_REGION] = 'valley';
    map[PEAK_REGION] = 'peak';
    const gated = new Set(slots.filter((id) => map[id] === 'cave' || map[id] === 'cliff'));
    // BFS from the start over ungated regions only.
    const seen = new Set([START_REGION]);
    const queue = [START_REGION];
    while (queue.length > 0) {
      const id = queue.shift();
      for (const dir of DIRS) {
        const n = regionNeighbor(id, dir.key);
        if (n === null || seen.has(n) || gated.has(n)) continue;
        seen.add(n);
        queue.push(n);
      }
    }
    const villageId = slots.find((id) => map[id] === 'village');
    const forestId = slots.find((id) => map[id] === 'forest');
    if (seen.has(villageId) && seen.has(forestId)) { twists = map; placed = { villageId, forestId }; break; }
  }
  if (!placed) throw new Error('twist placement failed');

  // Shared exit-gap offsets, so a gap lines up on both sides of an edge.
  const edgeOffsets = {};
  for (const id of REGION_IDS) {
    for (const dir of DIRS) {
      const n = regionNeighbor(id, dir.key);
      if (n === null) continue;
      const key = [Math.min(id, n), Math.max(id, n)].join('-');
      if (edgeOffsets[key] === undefined) {
        edgeOffsets[key] = (dir.key === 'n' || dir.key === 's')
          ? 6 + Math.floor(random() * (W - 14))
          : 4 + Math.floor(random() * (H - 10));
      }
    }
  }

  const regions = REGION_IDS.map((id) => buildRegion(id, twists[id], random, edgeOffsets));
  const byId = (id) => regions[id - 1];

  // Clues in 3 regions, sites in 3 other regions: the player must cross the pass to learn.
  const twistIds = [1, 2, 4, 5, 6, 8, 9];
  const clueRegions = pickN(random, twistIds, 3);
  const siteRegions = pickN(random, twistIds.filter((id) => !clueRegions.includes(id)), 3);
  const trueSiteIndex = Math.floor(random() * 3);
  const trueSiteRegion = siteRegions[trueSiteIndex];

  const clueKinds = shuffled(random, ['tracks', 'inscription', 'echo']);
  clueRegions.forEach((regionId, index) => {
    const region = byId(regionId);
    const spot = randomFloorTile(region, random, true);
    const dr = regionRow(trueSiteRegion) - regionRow(regionId);
    const dc = regionCol(trueSiteRegion) - regionCol(regionId);
    const distance = Math.abs(dr) + Math.abs(dc);
    region.clues.push({
      kind: clueKinds[index], x: spot.x, y: spot.y, region: regionId, found: false,
      text: clueText(clueKinds[index], dirWord(dr, dc), distance),
    });
  });
  siteRegions.forEach((regionId, index) => {
    const region = byId(regionId);
    const spot = randomFloorTile(region, random, true);
    region.sites.push({ kind: quest.siteKind, x: spot.x, y: spot.y, region: regionId, isTrue: index === trueSiteIndex, tried: false, done: false });
  });

  // Gear: lantern with the village elder, rope in the forest, always before their gates.
  const village = byId(placed.villageId);
  const npcSpot = randomFloorTile(village, random, true);
  village.npc = { x: npcSpot.x, y: npcSpot.y, talked: false };
  const lanternSpot = { x: Math.min(W - 2, npcSpot.x + 1), y: npcSpot.y };
  if (!WALKABLE.has(village.tiles[lanternSpot.y][lanternSpot.x])) lanternSpot.x = npcSpot.x;
  village.items.push({ kind: 'lantern', x: lanternSpot.x, y: lanternSpot.y });
  const forest = byId(placed.forestId);
  const ropeSpot = randomFloorTile(forest, random, true);
  forest.items.push({ kind: 'rope', x: ropeSpot.x, y: ropeSpot.y });

  // Rations and flares scattered across the pass.
  const stashRegions = pickN(random, twistIds, 4);
  stashRegions.forEach((regionId, index) => {
    const region = byId(regionId);
    const spot = randomFloorTile(region, random, true);
    region.items.push({ kind: index < 2 ? 'ration' : 'flare', x: spot.x, y: spot.y });
  });

  // Enemies by twist: wolves chase, wraiths telegraph, the beast waits at the true lair.
  const enemyPlan = { forest: ['wolf', 'wolf'], river: ['wolf'], cave: ['wraith'], cliff: ['wolf'], snow: ['wraith', 'wolf'], ruins: ['wraith'], peak: ['wraith'] };
  for (const region of regions) {
    const kinds = enemyPlan[region.twist] || [];
    for (const kind of kinds) {
      const spot = randomFloorTile(region, random, true);
      region.enemies.push({ kind, x: spot.x, y: spot.y, hp: ENEMY[kind].hp, cycle: 0, rearing: false, scared: 0, sleeping: kind === 'beast', stepCount: 0 });
    }
  }

  // The Summit shrine: the relic quest ends here.
  const peak = byId(PEAK_REGION);
  peak.tiles[3][Math.floor(W / 2)] = TILE.ALTAR;
  peak.altar = { x: Math.floor(W / 2), y: 3 };

  const start = byId(START_REGION);
  start.visited = true;
  const state = {
    seed: seedInt, seedText: seedCode(seedInt), questKey, quest,
    questState: 'seek', // seek -> carry (relic only) -> done
    regions, byId,
    player: {
      region: START_REGION, x: Math.floor(W / 2), y: Math.floor(H / 2),
      hp: PLAYER.hp, maxHp: PLAYER.hp, rations: PLAYER.rations, flares: PLAYER.flares,
      gear: { lantern: false, rope: false }, relic: false,
    },
    turns: 0, kills: 0, cluesFound: 0, sitesTried: 0,
    storm: false, stormTurn: 0, stormRegion: null, snowTicks: 0, lastHarm: '',
    log: [], over: null, elderHint: '',
    visitedBeforeStorm: null, trueSiteRegion,
  };
  return { state, random };
}

export function createWorld(seedInt) {
  const gen = generate(seedInt);
  const state = gen.state;
  // The step-time dice live on their own stream, seeded fresh here and again in
  // reset(): a fresh world must play the same way twice, not drift on the half-spent
  // worldgen stream.
  let random = createRandom(seedInt);

  function log(text, tone) {
    state.log.push({ text, tone: tone || 'info' });
    if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
  }

  function currentRegion() {
    return state.regions[state.player.region - 1];
  }

  function tileAt(region, x, y) {
    return region.tiles[y][x];
  }

  function entityAt(region, x, y) {
    for (const e of region.enemies) if (e.x === x && e.y === y) return { type: 'enemy', enemy: e };
    if (region.npc && region.npc.x === x && region.npc.y === y) return { type: 'npc', npc: region.npc };
    return null;
  }

  function exitAt(region, x, y) {
    for (const dir of DIRS) {
      const gap = region.exits[dir.key];
      if (!gap) continue;
      if ((gap.x === x && gap.y === y) || (gap.x + gap.dx === x && gap.y + gap.dy === y)) return dir;
    }
    return null;
  }

  function isBridgeTile(region, x, y) {
    return region.twist === 'river' && region.river && tileAt(region, x, y) === TILE.BRIDGE
      && x > 0 && y > 0 && x < W - 1 && y < H - 1;
  }

  function damagePlayer(amount, source) {
    state.player.hp -= amount;
    state.lastHarm = source;
    log(`-${amount} HP: ${source}.`, 'bad');
    if (state.player.hp <= 0) {
      state.player.hp = 0;
      state.over = { won: false, cause: source };
      log('The mountain keeps you.', 'bad');
    }
  }

  function winGame(cause) {
    state.over = { won: true, cause };
    state.questState = 'done';
    log(state.quest.winLine, 'good');
  }

  function triggerStorm() {
    state.storm = true;
    state.stormTurn = state.turns;
    state.stormRegion = state.player.region;
    state.visitedBeforeStorm = new Set(state.regions.filter((r) => r.visited).map((r) => r.id));
    log('The mountain answers your prying. A storm rolls over the pass!', 'bad');
    // A wraith forms out of the storm in this very region.
    const region = currentRegion();
    const spot = randomFloorTile(region, random, true);
    region.enemies.push({ kind: 'wraith', x: spot.x, y: spot.y, hp: ENEMY.wraith.hp, cycle: 0, rearing: false, scared: 0, sleeping: false, stepCount: 0 });
    log('A snow wraith forms out of the storm!', 'bad');
    // A rockslide seals one pass between two regions already crossed. Any single edge
    // of the 3x3 grid lies on a cycle, so the pass stays connected.
    const visited = state.regions.filter((r) => r.visited);
    const candidates = [];
    for (const r of visited) {
      for (const dir of DIRS) {
        const n = regionNeighbor(r.id, dir.key);
        if (n === null) continue;
        const other = state.regions[n - 1];
        if (!other.visited || n < r.id) continue;
        const gap = r.exits[dir.key];
        if (!gap) continue;
        const px = state.player.x;
        const py = state.player.y;
        const onGap = state.player.region === r.id && ((gap.x === px && gap.y === py) || (gap.x + gap.dx === px && gap.y + gap.dy === py));
        if (onGap) continue;
        candidates.push({ from: r, to: other, dir });
      }
    }
    if (candidates.length > 0) {
      const pick = candidates[Math.floor(random() * candidates.length)];
      const gap = pick.from.exits[pick.dir.key];
      pick.from.tiles[gap.y][gap.x] = TILE.ROCK;
      pick.from.tiles[gap.y + gap.dy][gap.x + gap.dx] = TILE.ROCK;
      const back = pick.to.exits[pick.dir.opposite];
      pick.to.tiles[back.y][back.x] = TILE.ROCK;
      pick.to.tiles[back.y + back.dy][back.x + back.dx] = TILE.ROCK;
      log(`A rockslide seals the pass between ${pick.from.name} and ${pick.to.name}.`, 'bad');
    }
    // The river rises and the snow deepens - but never over a clue, a site, gear,
    // a creature, the elder, the shrine, or the player: the storm changes the ground,
    // it does not bury what the run needs.
    const held = (r, x, y) => (state.player.region === r.id && state.player.x === x && state.player.y === y)
      || (r.npc && r.npc.x === x && r.npc.y === y)
      || (r.altar && r.altar.x === x && r.altar.y === y)
      || r.clues.some((c) => c.x === x && c.y === y)
      || r.sites.some((s) => s.x === x && s.y === y)
      || r.items.some((i) => i.x === x && i.y === y)
      || r.enemies.some((e) => e.x === x && e.y === y);
    for (const r of state.regions) {
      if (r.twist === 'river' && r.river) {
        for (let n = 0; n < 24; n += 1) {
          const y = 1 + Math.floor(random() * (H - 2));
          const x = Math.max(1, Math.min(W - 2, r.river.x - 1 + Math.floor(random() * 4)));
          if (r.tiles[y][x] === TILE.FLOOR && !held(r, x, y)) r.tiles[y][x] = TILE.WATER;
        }
      }
      if (r.twist === 'snow') {
        for (let n = 0; n < 30; n += 1) {
          const y = 1 + Math.floor(random() * (H - 2));
          const x = 1 + Math.floor(random() * (W - 2));
          if (r.tiles[y][x] === TILE.FLOOR && !held(r, x, y)) r.tiles[y][x] = TILE.SNOW;
        }
      }
    }
  }

  function collectClue(clue) {
    clue.found = true;
    state.cluesFound += 1;
    log(`Clue ${state.cluesFound}/3 - ${clue.text}`, 'good');
    if (state.cluesFound === 2 && !state.storm) triggerStorm();
  }

  function pickupItem(item, region) {
    region.items.splice(region.items.indexOf(item), 1);
    const p = state.player;
    if (item.kind === 'lantern') { p.gear.lantern = true; log('You take the lantern. The dark will not swallow you now.', 'good'); }
    else if (item.kind === 'rope') { p.gear.rope = true; log('You coil the rope over your shoulder. The cliffs can be climbed.', 'good'); }
    else if (item.kind === 'ration') { p.rations += 1; log('You pocket a ration. (+1 ration)', 'good'); }
    else if (item.kind === 'flare') { p.flares += 1; log('You pocket a flare. (+1 flare)', 'good'); }
  }

  function spawnNear(kind, count) {
    const region = currentRegion();
    let placed = 0;
    for (let tries = 0; tries < 40 && placed < count; tries += 1) {
      const x = Math.max(1, Math.min(W - 2, state.player.x + Math.floor(random() * 7) - 3));
      const y = Math.max(1, Math.min(H - 2, state.player.y + Math.floor(random() * 7) - 3));
      if (!WALKABLE.has(tileAt(region, x, y))) continue;
      if (entityAt(region, x, y)) continue;
      if (x === state.player.x && y === state.player.y) continue;
      region.enemies.push({ kind, x, y, hp: ENEMY[kind].hp, cycle: 0, rearing: false, scared: 0, sleeping: false, stepCount: 0 });
      placed += 1;
    }
  }

  function attemptSite(site) {
    if (site.tried) { log('You have searched this place before. Nothing more here.'); return; }
    site.tried = true;
    state.sitesTried += 1;
    if (site.isTrue) {
      if (state.questKey === 'relic') {
        state.player.relic = true;
        state.questState = 'carry';
        site.done = true;
        log('You lift the Sun Idol from the cairn. Carry it to the Summit shrine!', 'good');
      } else if (state.questKey === 'curse') {
        site.done = true;
        state.player.hp = Math.max(1, state.player.hp - 2);
        log('The curse bites as it breaks - and is gone. (-2 HP)', 'good');
        winGame('curse');
      } else {
        site.done = true;
        // The beast rears up on a walkable tile beside the lair, never inside a wall.
        const region = currentRegion();
        let lair = null;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const x = site.x + dx;
          const y = site.y + dy;
          if (x > 0 && y > 0 && x < W - 1 && y < H - 1 && WALKABLE.has(tileAt(region, x, y)) && !entityAt(region, x, y)) { lair = { x, y }; break; }
        }
        if (!lair) lair = randomFloorTile(region, random, true);
        region.enemies.push({ kind: 'beast', x: lair.x, y: lair.y, hp: ENEMY.beast.hp, cycle: 0, rearing: false, scared: 0, sleeping: false, stepCount: 0 });
        log('The ridge beast rears up from its lair!', 'bad');
      }
      return;
    }
    // A wrong guess is a twist, not a dead end: the mountain answers, and you can go on.
    if (state.questKey === 'relic') {
      spawnNear('wolf', 2);
      log('The cairn is empty - but something was nesting here! Wolves burst out!', 'bad');
    } else if (state.questKey === 'curse') {
      spawnNear('wraith', 1);
      damagePlayer(3, 'the wrong shrine\'s curse');
      if (!state.over) log('The wrong shrine curses you. A wraith forms from the snow!', 'bad');
    } else {
      spawnNear('wolf', 2);
      log('You call into the wrong dark - the wrong pack answers!', 'bad');
    }
  }

  function interact() {
    const p = state.player;
    const region = currentRegion();
    const near = (x, y) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= 1;
    if (region.npc && near(region.npc.x, region.npc.y)) {
      if (!region.npc.talked) {
        region.npc.talked = true;
        const dr = regionRow(state.trueSiteRegion) - regionRow(region.id);
        const dc = regionCol(state.trueSiteRegion) - regionCol(region.id);
        state.elderHint = `The elder points ${dirWord(dr, dc)}: "What you seek lies that way."`;
        p.rations += 1;
        log(`${state.elderHint} The elder presses a ration into your hands. (+1 ration)`, 'good');
      } else {
        log('The elder nods. "The mountain is listening."');
      }
      return;
    }
    for (const site of region.sites) {
      if (near(site.x, site.y)) { attemptSite(site); return; }
    }
    if (region.altar && near(region.altar.x, region.altar.y)) {
      if (state.questKey === 'relic' && p.relic) {
        winGame('relic');
      } else if (state.questKey === 'relic') {
        log('The shrine waits, empty-handed. The Idol is somewhere below.');
      } else {
        log('The Summit shrine. The wind says nothing yet.');
      }
      return;
    }
    log('Nothing here answers your call.');
  }

  function useFlare() {
    const p = state.player;
    if (p.flares <= 0) { log('No flares left.'); return; }
    const region = currentRegion();
    let best = null;
    let bestDist = 4;
    for (const e of region.enemies) {
      if (e.kind !== 'wolf' || e.scared > 0) continue;
      const d = Math.abs(e.x - p.x) + Math.abs(e.y - p.y);
      if (d < bestDist) { best = e; bestDist = d; }
    }
    if (!best) { log('No wolf close enough to scare.'); return; }
    p.flares -= 1;
    best.scared = 3;
    log('You crack a flare. The wolf yelps and bolts!', 'good');
  }

  function eatRation() {
    const p = state.player;
    if (p.rations <= 0) { log('No rations left.'); return; }
    if (p.hp >= p.maxHp) { log('Already full. Save it for the cold.'); return; }
    p.rations -= 1;
    p.hp = Math.min(p.maxHp, p.hp + 4);
    log('You eat. Warmth comes back. (+4 HP)', 'good');
  }

  function gateBlocked(targetRegion) {
    if (targetRegion.twist === 'cave' && !state.player.gear.lantern) return 'Darkness swallows the cave mouth. You need a lantern.';
    if (targetRegion.twist === 'cliff' && !state.player.gear.rope) return 'The cliff face is sheer. You need a rope.';
    return null;
  }

  function tryMove(dx, dy) {
    const p = state.player;
    const region = currentRegion();
    const nx = p.x + dx;
    const ny = p.y + dy;
    if (nx < 0 || ny < 0 || nx >= W || ny >= H) return;
    const hit = entityAt(region, nx, ny);
    if (hit && hit.type === 'enemy') {
      attackEnemy(hit.enemy);
      return;
    }
    if (hit && hit.type === 'npc') return;
    const tile = tileAt(region, nx, ny);
    if (!WALKABLE.has(tile)) return;
    const exit = exitAt(region, nx, ny);
    if (exit) {
      const target = state.regions[regionNeighbor(region.id, exit.key) - 1];
      const blocked = gateBlocked(target);
      if (blocked) { log(blocked, 'bad'); return; }
      const back = target.exits[exit.opposite];
      p.region = target.id;
      p.x = back.key === 'e' ? W - 2 : back.key === 'w' ? 1 : back.x;
      p.y = back.key === 's' ? H - 2 : back.key === 'n' ? 1 : back.y;
      // Land one step inside, on the gap row/column.
      if (exit.key === 'e') { p.x = 1; p.y = back.y; }
      if (exit.key === 'w') { p.x = W - 2; p.y = back.y; }
      if (exit.key === 's') { p.y = 1; p.x = back.x; }
      if (exit.key === 'n') { p.y = H - 2; p.x = back.x; }
      if (!target.visited) {
        target.visited = true;
        log(`You enter ${target.name} (Region ${target.id}). ${TWISTS[target.twist].flavor}`);
      } else {
        log(`You enter ${target.name} (Region ${target.id}).`);
      }
      return;
    }
    p.x = nx;
    p.y = ny;
    // Pickups and clues are found by walking over them.
    const item = region.items.find((i) => i.x === nx && i.y === ny);
    if (item) pickupItem(item, region);
    const clue = region.clues.find((c) => c.x === nx && c.y === ny && !c.found);
    if (clue) collectClue(clue);
    // The river's current drags anyone standing on its bridge one step downstream.
    if (isBridgeTile(region, p.x, p.y)) {
      const by = p.y + 1;
      if (by < H - 1 && WALKABLE.has(tileAt(region, p.x, by)) && !entityAt(region, p.x, by)) {
        p.y = by;
        log('The current drags you downstream.', 'bad');
      }
    }
  }

  function attackEnemy(enemy) {
    enemy.hp -= PLAYER_DAMAGE;
    log(`You strike the ${ENEMY[enemy.kind].name}. (${Math.max(0, enemy.hp)} HP left)`);
    if (enemy.hp <= 0) {
      const region = currentRegion();
      region.enemies.splice(region.enemies.indexOf(enemy), 1);
      state.kills += 1;
      log(`The ${ENEMY[enemy.kind].name} falls.`, 'good');
      if (enemy.kind === 'beast' && state.questKey === 'beast') winGame('beast');
    }
  }

  function enemyStep(enemy) {
    const p = state.player;
    const region = currentRegion();
    const dist = Math.abs(enemy.x - p.x) + Math.abs(enemy.y - p.y);
    const adjacent = dist === 1;
    if (enemy.scared > 0) {
      enemy.scared -= 1;
      stepAway(enemy, p);
      return;
    }
    if (enemy.kind === 'wraith') {
      if (enemy.rearing) {
        enemy.rearing = false;
        enemy.cycle = 0;
        if (adjacent) {
          damagePlayer(ENEMY.wraith.heavy, 'the wraith\'s crushing blow');
        } else {
          stepToward(enemy, p, 2);
          log('The wraith lunges through the snow!');
        }
        return;
      }
      enemy.cycle += 1;
      if (enemy.cycle >= 3) {
        enemy.rearing = true;
        log('The snow wraith rears back - strike now, or step away!', 'bad');
        return;
      }
      if (adjacent) { damagePlayer(ENEMY.wraith.damage, 'the snow wraith'); return; }
      if (enemy.stepCount % 2 === 0) stepToward(enemy, p, 1);
      enemy.stepCount += 1;
      return;
    }
    if (enemy.kind === 'beast') {
      if (enemy.sleeping) {
        if (dist <= 6) {
          enemy.sleeping = false;
          log('The ridge beast wakes!', 'bad');
        }
        return;
      }
      if (adjacent) { damagePlayer(ENEMY.beast.damage, 'the ridge beast'); return; }
      stepToward(enemy, p, 1);
      return;
    }
    // Wolf: fast, chases, frail.
    if (adjacent) { damagePlayer(ENEMY.wolf.damage, 'a crag wolf'); return; }
    if (dist <= 8) stepToward(enemy, p, 1);
    else {
      const dir = DIRS[Math.floor(random() * DIRS.length)];
      const nx = enemy.x + dir.dx;
      const ny = enemy.y + dir.dy;
      if (nx > 0 && ny > 0 && nx < W - 1 && ny < H - 1 && WALKABLE.has(tileAt(region, nx, ny)) && !entityAt(region, nx, ny)) {
        enemy.x = nx;
        enemy.y = ny;
      }
    }
  }

  function stepToward(enemy, p, steps) {
    const region = currentRegion();
    for (let s = 0; s < steps; s += 1) {
      const dx = p.x - enemy.x;
      const dy = p.y - enemy.y;
      const options = [];
      if (Math.abs(dx) >= Math.abs(dy)) {
        if (dx !== 0) options.push([Math.sign(dx), 0]);
        if (dy !== 0) options.push([0, Math.sign(dy)]);
      } else {
        if (dy !== 0) options.push([0, Math.sign(dy)]);
        if (dx !== 0) options.push([Math.sign(dx), 0]);
      }
      let moved = false;
      for (const [mx, my] of options) {
        const nx = enemy.x + mx;
        const ny = enemy.y + my;
        if (nx <= 0 || ny <= 0 || nx >= W - 1 || ny >= H - 1) continue;
        if (!WALKABLE.has(tileAt(region, nx, ny))) continue;
        if (entityAt(region, nx, ny)) continue;
        if (nx === p.x && ny === p.y) continue;
        enemy.x = nx;
        enemy.y = ny;
        moved = true;
        break;
      }
      if (!moved) break;
    }
  }

  function stepAway(enemy, p) {
    const region = currentRegion();
    const options = [];
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx !== 0) options.push([Math.sign(dx), 0]);
      if (dy !== 0) options.push([0, Math.sign(dy)]);
    } else {
      if (dy !== 0) options.push([0, Math.sign(dy)]);
      if (dx !== 0) options.push([Math.sign(dx), 0]);
    }
    for (const [mx, my] of options) {
      const nx = enemy.x + mx;
      const ny = enemy.y + my;
      if (nx <= 0 || ny <= 0 || nx >= W - 1 || ny >= H - 1) continue;
      if (!WALKABLE.has(tileAt(region, nx, ny))) continue;
      if (entityAt(region, nx, ny)) continue;
      enemy.x = nx;
      enemy.y = ny;
      return;
    }
  }

  function sightRadius() {
    const region = currentRegion();
    let radius = SIGHT.base;
    if (region.twist === 'forest') radius = SIGHT.forest;
    if (region.twist === 'cave') radius = state.player.gear.lantern ? SIGHT.caveLit : SIGHT.caveDark;
    if (state.storm) radius = Math.max(2, radius - SIGHT.stormPenalty);
    return radius;
  }

  function markSeen() {
    const region = currentRegion();
    const p = state.player;
    const radius = sightRadius();
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= radius) region.seen.add(`${x},${y}`);
      }
    }
  }

  /** One turn. `action` is {type:'move',dx,dy} | {type:'interact'} | {type:'flare'} | {type:'ration'} | {type:'wait'}. */
  function step(action) {
    if (state.over) return;
    state.turns += 1;
    if (action.type === 'move') tryMove(action.dx, action.dy);
    else if (action.type === 'interact') interact();
    else if (action.type === 'flare') useFlare();
    else if (action.type === 'ration') eatRation();
    if (state.over) { markSeen(); return; }
    // The region's creatures answer, one step each.
    for (const enemy of currentRegion().enemies.slice()) {
      if (state.over) break;
      enemyStep(enemy);
    }
    if (state.over) { markSeen(); return; }
    // The cold of the snowfield, and the storm that feeds it.
    const region = currentRegion();
    if (region.twist === 'snow') {
      state.snowTicks += 1;
      const limit = state.storm ? SNOW_TICKS_STORM : SNOW_TICKS;
      if (state.snowTicks >= limit) {
        state.snowTicks = 0;
        damagePlayer(1, 'the biting cold');
      }
    }
    // Healing ground: the valley mends a little each turn spent there.
    if (region.twist === 'valley' && state.player.hp < state.player.maxHp && state.turns % 3 === 0) {
      state.player.hp += 1;
      log('The valley air mends you. (+1 HP)', 'good');
    }
    markSeen();
  }

  function reset() {
    const fresh = generate(seedInt);
    Object.keys(state).forEach((k) => { delete state[k]; });
    Object.assign(state, fresh.state);
    random = createRandom(seedInt);
    state.log.length = 0;
    log(`Seed ${state.seedText}. Quest: ${state.quest.name}.`, 'info');
    log(state.quest.brief, 'info');
  }

  log(`Seed ${state.seedText}. Quest: ${state.quest.name}.`, 'info');
  log(state.quest.brief, 'info');
  log('Read the signpost. The mountain is listening.', 'info');
  markSeen();

  return { state, step, reset, currentRegion, sightRadius, tileAt, exitAt, entityAt };
}

// ---- pathfinding helpers shared by the autopilot and the shot stager ----

/** Breadth-first search inside one region. `isGoal(x, y)` names the target tiles. */
export function findPathInRegion(region, sx, sy, isGoal) {
  // Creatures are walls for the path, not for the destination: the elder is never
  // stepped through, and a hunt ends on the beast's own tile.
  const blocked = (x, y) => (region.npc && region.npc.x === x && region.npc.y === y)
    || region.enemies.some((e) => e.x === x && e.y === y);
  const prev = new Map();
  const startKey = `${sx},${sy}`;
  prev.set(startKey, null);
  const queue = [[sx, sy]];
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    if (isGoal(x, y) && !(x === sx && y === sy)) {
      const path = [];
      let key = `${x},${y}`;
      while (key !== startKey) {
        const [px, py] = key.split(',').map(Number);
        path.unshift([px, py]);
        key = prev.get(key);
      }
      return path;
    }
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const key = `${nx},${ny}`;
      if (prev.has(key)) continue;
      if (!WALKABLE.has(region.tiles[ny][nx])) continue;
      if (blocked(nx, ny) && !isGoal(nx, ny)) continue;
      prev.set(key, `${x},${y}`);
      queue.push([nx, ny]);
    }
  }
  return null;
}

/** Route across the 3x3 region grid. `canEnter(region)` enforces gates (gear). */
export function findRegionRoute(regions, fromId, toId, canEnter) {
  if (fromId === toId) return [fromId];
  const prev = new Map([[fromId, null]]);
  const queue = [fromId];
  while (queue.length > 0) {
    const id = queue.shift();
    for (const dir of DIRS) {
      const n = regionNeighbor(id, dir.key);
      if (n === null || prev.has(n)) continue;
      if (!canEnter(regions[n - 1])) continue;
      // A rockslide seals a pass by turning its gap tiles to rock: the edge is gone,
      // and the route must go around it instead of marching into a wall.
      const gap = regions[id - 1].exits[dir.key];
      if (!gap) continue;
      const from = regions[id - 1];
      if (!WALKABLE.has(from.tiles[gap.y][gap.x]) || !WALKABLE.has(from.tiles[gap.y + gap.dy][gap.x + gap.dx])) continue;
      prev.set(n, id);
      if (n === toId) {
        const route = [n];
        let cur = id;
        while (cur !== fromId) { route.unshift(cur); cur = prev.get(cur); }
        route.unshift(fromId);
        return route;
      }
      queue.push(n);
    }
  }
  return null;
}
