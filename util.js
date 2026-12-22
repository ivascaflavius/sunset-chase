/* =========================================================================
   SUNSET CHASE — util.js
   Small shared helpers: math, colours (as [r,g,b] arrays), seeded random
   numbers and offscreen canvases.
   ========================================================================= */

const Util = (() => {
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  function rgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const css = (c, a = 1) => (a >= 1
    ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
    : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`);
  // Multiply a colour's brightness, clamped to the displayable range.
  const lit = (c, k) => [clamp(c[0] * k, 0, 255), clamp(c[1] * k, 0, 255), clamp(c[2] * k, 0, 255)];

  // Deterministic PRNG (mulberry32): the same seed always gives the same road.
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Combine numbers into one seed.
  function hash(...nums) {
    let h = 2166136261;
    nums.forEach((n) => { h = Math.imul(h ^ (n >>> 0), 16777619); h ^= h >>> 13; });
    return h >>> 0;
  }

  function weighted(table, roll) {
    let total = 0;
    for (const e of table) total += e[1];
    let acc = 0;
    for (const e of table) { acc += e[1]; if (roll < acc / total) return e[0]; }
    return table[table.length - 1][0];
  }

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    return c;
  }

  return { clamp, lerp, smooth, rgb, mix, css, lit, rng, hash, weighted, canvas };
})();
