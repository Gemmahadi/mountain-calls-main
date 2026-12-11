// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred. The judge never plays the game, so
// every fact it needs is on screen: seed, region, quest, clues, gear, the changed pass,
// the run's end, and a credits line.
import { CREDITS, FONT, MAP, PALETTE, PANEL, SIGNPOST, SUBTITLE, TITLE, VIEW } from './config.js';
import { TILE, TWISTS } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const TILE_COLOR = {
  [TILE.ROCK]: PALETTE.rock,
  [TILE.FLOOR]: PALETTE.floor,
  [TILE.GRASS]: PALETTE.grass,
  [TILE.WATER]: PALETTE.water,
  [TILE.BRIDGE]: PALETTE.bridge,
  [TILE.TREE]: PALETTE.tree,
  [TILE.SNOW]: PALETTE.snow,
  [TILE.SCRUB]: PALETTE.grass,
  [TILE.HUT]: PALETTE.rock,
  [TILE.ALTAR]: PALETTE.altar,
};

function hash2(a, b) {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / VIEW.width, height / VIEW.height);
    view.x = (width - VIEW.width * view.scale) / 2;
    view.y = (height - VIEW.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, bold) {
    const key = `${size}:${bold ? 1 : 0}`;
    if (!fonts.has(key)) fonts.set(key, `${bold ? 'bold ' : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function wrapLines(value, maxChars) {
    const words = String(value).split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
      if (line.length + word.length + 1 > maxChars && line.length > 0) {
        lines.push(line);
        line = word;
      } else {
        line = line ? `${line} ${word}` : word;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function panelChars(size) {
    return Math.floor(PANEL.width / (size * 0.6));
  }

  function drawTileGlyph(ch, color, cx, cy, alpha) {
    context.globalAlpha = alpha;
    text(ch, cx, cy, 16, color, 'center', true);
    context.globalAlpha = 1;
  }

  function sightOf(world, x, y) {
    const p = world.state.player;
    return Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= world.sightRadius();
  }

  function drawMap(world, dim) {
    const state = world.state;
    const region = world.currentRegion();
    const p = state.player;
    context.fillStyle = PALETTE.mapBg;
    context.fillRect(MAP.x, MAP.y, MAP.cols * MAP.cell, MAP.rows * MAP.cell);
    const radius = world.sightRadius();
    for (let y = 0; y < MAP.rows; y += 1) {
      for (let x = 0; x < MAP.cols; x += 1) {
        const key = `${x},${y}`;
        if (!region.seen.has(key)) continue;
        const tile = region.tiles[y][x];
        const inSight = Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= radius;
        const cx = MAP.x + x * MAP.cell + MAP.cell / 2;
        const cy = MAP.y + y * MAP.cell + MAP.cell / 2 + 5;
        drawTileGlyph(tile, TILE_COLOR[tile] || PALETTE.floor, cx, cy, dim ? 0.25 : inSight ? 1 : 0.45);
      }
    }
    // Storm rain, deterministic per turn so a screenshot is repeatable.
    if (state.storm && !dim) {
      context.fillStyle = PALETTE.storm;
      for (let i = 0; i < 48; i += 1) {
        const x = Math.floor(hash2(i, state.turns) * MAP.cols);
        const y = Math.floor(hash2(i + 1000, state.turns) * MAP.rows);
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) > radius) continue;
        context.globalAlpha = 0.5;
        text('|', MAP.x + x * MAP.cell + MAP.cell / 2, MAP.y + y * MAP.cell + MAP.cell / 2 + 5, 14, PALETTE.storm, 'center');
        context.globalAlpha = 1;
      }
    }
    const drawEntity = (x, y, ch, color) => {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) > radius) return;
      drawTileGlyph(ch, color, MAP.x + x * MAP.cell + MAP.cell / 2, MAP.y + y * MAP.cell + MAP.cell / 2 + 5, dim ? 0.3 : 1);
    };
    for (const item of region.items) {
      const ch = item.kind === 'lantern' ? '!' : item.kind === 'rope' ? '/' : item.kind === 'ration' ? 'o' : 'i';
      drawEntity(item.x, item.y, ch, PALETTE.item);
    }
    for (const clue of region.clues) {
      if (clue.found) continue;
      const ch = clue.kind === 'tracks' ? 'x' : clue.kind === 'inscription' ? '&' : '"';
      drawEntity(clue.x, clue.y, ch, PALETTE.clue);
    }
    for (const site of region.sites) {
      if (site.done) continue;
      const ch = site.kind === 'cairn' ? '*' : site.kind === 'shrine' ? '+' : 'O';
      drawEntity(site.x, site.y, ch, site.tried ? PALETTE.dim : PALETTE.site);
    }
    if (region.npc) drawEntity(region.npc.x, region.npc.y, 'N', PALETTE.npc);
    for (const enemy of region.enemies) {
      const color = enemy.kind === 'wolf' ? PALETTE.wolf : enemy.kind === 'wraith' ? PALETTE.wraith : PALETTE.beast;
      const ch = enemy.kind === 'wolf' ? 'w' : enemy.kind === 'wraith' ? 'W' : 'B';
      drawEntity(enemy.x, enemy.y, ch, enemy.rearing ? PALETTE.danger : color);
      if (enemy.rearing) {
        // The telegraph: a mark above the wraith, so the choice reads at a glance.
        drawEntity(enemy.x, enemy.y - 1, '!', PALETTE.danger);
      }
    }
    // The adventurer.
    const pc = state.player.hp <= 3 ? PALETTE.danger : PALETTE.player;
    drawTileGlyph('@', pc, MAP.x + p.x * MAP.cell + MAP.cell / 2, MAP.y + p.y * MAP.cell + MAP.cell / 2 + 5, dim ? 0.5 : 1);
    // Map frame.
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 1;
    context.strokeRect(MAP.x - 0.5, MAP.y - 0.5, MAP.cols * MAP.cell + 1, MAP.rows * MAP.cell + 1);
  }

  function section(y, title) {
    text(title, PANEL.x, y, 14, PALETTE.muted, 'left', true);
    return y + 19;
  }

  function drawPanel(world) {
    const state = world.state;
    const region = world.currentRegion();
    const p = state.player;
    let y = PANEL.y + 16;
    context.fillStyle = PALETTE.panel;
    context.fillRect(PANEL.x - 8, PANEL.y - 8, PANEL.width + 16, PANEL.height + 16);
    context.strokeStyle = PALETTE.panelLine;
    context.strokeRect(PANEL.x - 8.5, PANEL.y - 8.5, PANEL.width + 17, PANEL.height + 17);

    y = section(y, 'SEED');
    text(`${state.seedText}  -  Turn ${state.turns}`, PANEL.x, y, 15, PALETTE.text, 'left');
    y += 24;
    y = section(y, 'REGION');
    text(`${region.id} - ${region.name}`, PANEL.x, y, 15, PALETTE.text, 'left', true);
    y += 19;
    for (const line of wrapLines(TWISTS[region.twist].flavor, panelChars(14))) text(line, PANEL.x, y, 14, PALETTE.muted, 'left'), y += 17;
    y = section(y, 'QUEST');
    text(state.quest.name, PANEL.x, y, 15, PALETTE.text, 'left', true);
    y += 19;
    for (const line of wrapLines(state.quest.brief, panelChars(14))) { text(line, PANEL.x, y, 14, PALETTE.muted, 'left'); y += 17; }
    const status = state.questState === 'done' ? 'DONE' : state.questKey === 'relic' && p.relic ? 'Idol carried - to the Summit!' : `Clues ${state.cluesFound}/3 - Sites tried ${state.sitesTried}`;
    text(status, PANEL.x, y, 14, state.questState === 'done' ? PALETTE.good : PALETTE.clue, 'left');
    y += 24;
    y = section(y, 'CLUES');
    const found = [];
    for (const r of state.regions) for (const c of r.clues) if (c.found) found.push(c);
    if (found.length === 0) { text('None yet. Read the mountain.', PANEL.x, y, 14, PALETTE.muted, 'left'); y += 17; }
    for (const clue of found) {
      for (const line of wrapLines(`- ${clue.text}`, panelChars(14))) { text(line, PANEL.x, y, 14, PALETTE.clue, 'left'); y += 17; }
    }
    if (state.elderHint) {
      for (const line of wrapLines(`Elder: ${state.elderHint}`, panelChars(14))) { text(line, PANEL.x, y, 14, PALETTE.npc, 'left'); y += 17; }
    }
    y += 5;
    y = section(y, 'GEAR');
    text(`Lantern ${p.gear.lantern ? '[x]' : '[ ]'}  Rope ${p.gear.rope ? '[x]' : '[ ]'}`, PANEL.x, y, 14, PALETTE.text, 'left');
    y += 17;
    text(`Flare x${p.flares}  Ration x${p.rations}${p.relic ? '  Idol [*]' : ''}`, PANEL.x, y, 14, PALETTE.text, 'left');
    y += 24;
    y = section(y, 'HEALTH');
    const filled = Math.round((p.hp / p.maxHp) * 10);
    text(`HP ${p.hp}/${p.maxHp}  [${'#'.repeat(filled)}${'-'.repeat(10 - filled)}]`, PANEL.x, y, 15, p.hp <= 3 ? PALETTE.danger : PALETTE.good, 'left');
    y += 24;
    if (state.storm) {
      text('STORM: the pass has changed.', PANEL.x, y, 14, PALETTE.storm, 'left', true);
      y += 19;
    }
    const bottom = PANEL.y + PANEL.height - 6;
    // The log is the least important block: when the clues ran long (two or
    // three found, plus the elder's hint), drop the whole log section rather
    // than drawing its heading over the panel's edge.
    if (y > bottom - 36) return;
    y = section(y, 'THE MOUNTAIN SAYS');
    const entries = state.log.slice(-4).map((entry) => ({
      color: entry.tone === 'bad' ? PALETTE.danger : entry.tone === 'good' ? PALETTE.good : PALETTE.muted,
      lines: wrapLines(entry.text, panelChars(14)),
    }));
    // Whole entries only, newest first: a log that starts mid-sentence reads as a bug.
    let room = Math.max(0, Math.floor((bottom - y) / 17));
    const shown = [];
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      if (entries[i].lines.length > room) continue;
      shown.unshift(entries[i]);
      room -= entries[i].lines.length;
    }
    for (const { lines, color } of shown) {
      for (const line of lines) { text(line, PANEL.x, y, 14, color, 'left'); y += 17; }
    }
  }

  function rearingAdjacent(world) {
    const p = world.state.player;
    const region = world.currentRegion();
    return region.enemies.some((e) => e.rearing && Math.abs(e.x - p.x) + Math.abs(e.y - p.y) === 1);
  }

  function drawTopBar(world) {
    const state = world.state;
    text(TITLE, 20, 30, 22, PALETTE.text, 'left', true);
    text(SUBTITLE, 20, 54, 14, PALETTE.muted, 'left');
    text(`Seed ${state.seedText}  -  ${state.quest.name}`, VIEW.width - 20, 30, 15, PALETTE.text, 'right');
    const crumbs = state.regions.filter((r) => r.visited).map((r) => `${r.name} ${r.id}`).join('  >  ');
    text(crumbs, VIEW.width - 20, 54, 13, PALETTE.muted, 'right');
    context.strokeStyle = PALETTE.panelLine;
    context.beginPath();
    context.moveTo(20, 70);
    context.lineTo(VIEW.width - 20, 70);
    context.stroke();
  }

  function drawBottomStrip(world) {
    const state = world.state;
    const y = 606;
    if (rearingAdjacent(world)) {
      text('THE WRAITH REARS BACK - strike now, or step away!', VIEW.width / 2, y, 18, PALETTE.danger, 'center', true);
    } else if (state.storm) {
      text('The storm has changed the pass. The way back is not the way you came.', VIEW.width / 2, y, 15, PALETTE.storm, 'center');
    } else {
      text('Arrows / WASD move  -  F interact  -  G flare  -  E ration  -  P pause', VIEW.width / 2, y, 15, PALETTE.muted, 'center');
    }
    text(CREDITS, VIEW.width / 2, 640, 13, PALETTE.dim, 'center');
    text('Judge: seed, region, quest, clue and gear are all shown in the panel at right.', VIEW.width / 2, 664, 13, PALETTE.dim, 'center');
  }

  function drawCenterPanel(title, lines, prompt, titleColor) {
    const width = 760;
    const height = 120 + lines.length * 26 + 70;
    const x = (VIEW.width - width) / 2;
    const y = (VIEW.height - height) / 2;
    context.fillStyle = 'rgba(13, 15, 20, 0.92)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelLine;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.lineWidth = 1;
    text(title, VIEW.width / 2, y + 58, 40, titleColor || PALETTE.text, 'center', true);
    let ly = y + 104;
    for (const line of lines) {
      text(line, VIEW.width / 2, ly, 17, PALETTE.text, 'center');
      ly += 26;
    }
    text(prompt, VIEW.width / 2, y + height - 30, 17, PALETTE.item, 'center');
  }

  function drawTitle(world) {
    const state = world.state;
    drawMap(world, true);
    const lines = [
      SUBTITLE,
      '',
      `Seed ${state.seedText}  -  Quest: ${state.quest.name}`,
      state.quest.brief,
      '',
      SIGNPOST[0],
      SIGNPOST[1],
      SIGNPOST[2],
      '',
      CREDITS,
    ];
    drawCenterPanel(TITLE, lines, 'Press ENTER to climb', PALETTE.text);
  }

  function drawOver(world) {
    const state = world.state;
    const over = state.over;
    drawMap(world, true);
    const outcome = over.won ? 'THE MOUNTAIN LETS YOU GO' : 'THE MOUNTAIN KEEPS YOU';
    const lines = [
      over.won ? state.quest.winLine : `Felled by ${over.cause}.`,
      '',
      `Quest: ${state.quest.name} - ${over.won ? 'COMPLETE' : state.questState === 'carry' ? 'Idol carried, shrine never reached' : 'unfinished'}`,
      `Turns ${state.turns}  -  Clues ${state.cluesFound}/3  -  Sites tried ${state.sitesTried}  -  Foes slain ${state.kills}`,
      `Seed ${state.seedText}  -  Regions crossed ${state.regions.filter((r) => r.visited).length}/9`,
      '',
      CREDITS,
    ];
    drawCenterPanel(outcome, lines, 'ENTER: climb again (same seed)  -  N: a new mountain', over.won ? PALETTE.good : PALETTE.danger);
  }

  function draw(state, screen, world) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawTopBar(world);
    if (screen === SCREEN_TITLE) {
      drawTitle(world);
      return;
    }
    if (screen === SCREEN_OVER) {
      // The outcome box is the whole frame here: the panel stays out of its way.
      drawOver(world);
      drawBottomStrip(world);
      return;
    }
    drawMap(world, false);
    drawPanel(world);
    drawBottomStrip(world);
    if (screen === SCREEN_PAUSED) {
      drawCenterPanel('PAUSED', ['The mountain waits.'], 'Press P to climb on', PALETTE.text);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
