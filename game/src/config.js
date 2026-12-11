// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical
// area; the renderer scales it to the window, so no rule below depends on the screen size.
export const VIEW = { width: 1280, height: 720 };

// The ASCII map: 46 columns by 24 rows of 20px cells, top-left at (20, 96).
export const MAP = { cols: 46, rows: 24, cell: 20, x: 20, y: 96 };

// The right-hand panel: seed, region, quest, clues, gear, health and the message log.
export const PANEL = { x: 960, y: 96, width: 300, height: 500 };

export const PLAYER = { hp: 10, rations: 1, flares: 1 };

// A turn is one keypress. Holding a key repeats, throttled by the main loop.
export const TURN_MS = 120;

export const ENEMY = {
  wolf: { hp: 3, damage: 1, glyph: 'w', name: 'crag wolf' },
  wraith: { hp: 4, damage: 1, heavy: 3, glyph: 'W', name: 'snow wraith' },
  beast: { hp: 8, damage: 2, glyph: 'B', name: 'ridge beast' },
};

// The player strikes for 2: a wolf falls in two blows, a wraith in two, the beast in
// four - a beast fight costs about 6 HP, winnable with rations, never free.
export const PLAYER_DAMAGE = 2;

// Snow drains 1 HP every SNOW_TICKS turns in the snow region (faster in a storm).
export const SNOW_TICKS = 12;
export const SNOW_TICKS_STORM = 8;

// How far the player can see, in tiles, by place. Forest and cave close in.
export const SIGHT = { base: 9, forest: 4, caveDark: 2, caveLit: 7, stormPenalty: 1 };

export const PALETTE = {
  backdrop: '#0d0f14',
  topbar: '#141821',
  mapBg: '#10131a',
  panel: '#171b26',
  panelLine: '#2a3040',
  text: '#e8e4d8',
  muted: '#8b93a3',
  dim: '#4a5160',
  floor: '#6b7280',
  grass: '#5d7a52',
  water: '#3f7fa8',
  tree: '#3f6b3a',
  rock: '#565d6b',
  snow: '#aab8cc',
  bridge: '#c9a86a',
  altar: '#d8b45a',
  player: '#ffd54a',
  wolf: '#e07840',
  wraith: '#b48ce8',
  beast: '#e5534b',
  item: '#f2c94c',
  clue: '#4fc3f7',
  npc: '#7fd67f',
  site: '#e88cc9',
  exit: '#e8e4d8',
  danger: '#ff6b5e',
  good: '#7fd67f',
  storm: '#9db8d8',
};

export const FONT = '"Courier New", ui-monospace, monospace';

// The mountain's own words. The game is an original work: no names, art or levels are
// copied from any existing game.
export const TITLE = 'WHEN THE MOUNTAIN CALLS';
export const SUBTITLE = 'An ASCII deduction roguelike';
export const CREDITS = 'An original game by GEMMA WORKS - ASCII only, no assets, no libraries';
export const SIGNPOST = [
  'Move: arrows or WASD - one turn per step.',
  'F: read, talk, search - G: flare - E: eat a ration.',
  'No quest markers. Read the mountain. Trust the clues.',
];
