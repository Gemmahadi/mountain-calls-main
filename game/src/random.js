// A small seeded random number generator (mulberry32): the same seed gives the same
// mountain, which is what makes the game and its screenshot scenes repeatable.
export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turn a seed string (or number) into a 32-bit integer. The seed code is shown in the game. */
export function hashSeed(value) {
  const text = String(value);
  let h = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    h ^= text.charCodeAt(index);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

/** A short readable seed code from an integer seed. */
export function seedCode(seed) {
  const n = (seed >>> 0).toString(36).toUpperCase();
  return `MT-${n.padStart(7, '0')}`;
}
