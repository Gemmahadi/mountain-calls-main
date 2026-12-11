# When the Mountain Calls — The ASCII Roguelike

[![make.fun · u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![rank](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/Gemmahadi/mountain-calls-main/rank.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)
[![reward](https://make.fun/badge/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890/Gemmahadi/mountain-calls-main/reward.svg)](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890?utm_source=github&utm_medium=readme&utm_campaign=u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890)

An original ASCII deduction roguelike for the make.fun bounty
[`u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890`](https://make.fun/bounty/u-quiet-falcon-97-8854-when-the-mountain-calls-the-360c3890) (USD 8, one place).

One adventurer (`@`) crosses a seeded mountain pass of nine connected regions, one
keyboard turn at a time. Each seed sets a single quest — recover a relic, break a
curse, or drive out a beast — and a chain of three environmental clues (tracks, an
inscription, the wind's hum) across three different regions. There are no quest
markers: the player deduces the place from the clues' bearings, and a wrong guess
brings a twist — a curse, or a wolf pack — but the run stays winnable.

Each region has one cheap twist: the forest closes your sight, the river's current
drags you, the cave needs a lantern, the cliff needs a rope, the snow bites, the
village elder knows things, the ruins remember. Gear is always placed before its
gate, so the pass never soft-locks. Find the second clue and the mountain answers:
a storm rolls over the pass, a rockslide seals one way back, and the return journey
is not the journey out. Death ends the run, and the run reports its outcome.

## Play

Serve `game/` with any static server and open `game/index.html` in desktop Chrome
(`node serve.ts` serves it on http://localhost:8080). No network, no build step.

- Move: arrows or WASD — one turn per step.
- F: read, talk, search. G: flare (scares a wolf). E: eat a ration.
- Space: wait. P: pause. R: climb again. N: a new mountain.
- `?seed=N` fixes the mountain; the seed code is shown in the game.

## Shots

The four screenshots are staged by `?shot=start|play|return|end` (see `shots.json`):
the title over the fresh valley, a mid-game fight beside a rearing wraith, the
storm-changed pass on the way back, and a run's end with its outcome.

## Layout

- `main.ts` — the hand-in program (kit starter, unchanged): copies `game/` and
  `screenshots/` to `/output` and writes `dossier.json` with the kit's library.
- `game/src/world.js` — rules only: generation, quest, combat, storm. No DOM.
- `game/src/render.js` — drawing only: the ASCII map and the panel the judge reads.
- `game/src/autopilot.js` — a deterministic pilot for the shot scenes and tests.
- `game/src/shots.js`, `game/src/main.js`, `game/src/input.js`, `game/src/random.js`,
  `game/src/config.js` — one job each, named for it.

An original game by GEMMA WORKS. ASCII only, no assets, no libraries, no code
copied from any other game.
