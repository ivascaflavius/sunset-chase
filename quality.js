/* =========================================================================
   SUNSET CHASE — quality.js
   How hard the picture works. Three levels, picked by the player or found by
   watching how long frames take. The level that worked is remembered with the
   size of window it was found for, so the next visit starts there.
   Levels only change how the game looks, never how it plays.
   ========================================================================= */

const Quality = (() => {
  const LEVELS = ['low', 'medium', 'high'];
  const DEFAULTS = { mode: 'auto', level: null, area: 0, at: 0, cap: false, fps: false };

  // pixels: most the canvas may have. sharp: highest pixel ratio. extras: glitter
  // on the sea and light on the road. cars: pixels of stored car pictures.
  const SPEC = {
    high: { pixels: 7e6, sharp: 2, extras: true, cars: 20e6 },
    medium: { pixels: 2.4e6, sharp: 1.5, extras: true, cars: 12e6 },
    low: { pixels: 1e6, sharp: 1, extras: false, cars: 6e6 },
  };
  const RETRY_AFTER = 7 * 24 * 3600 * 1000; // a level found once is tried a step higher a week later
  const WARM_UP = 1.2;  // seconds ignored after the picture appears or comes back
  const WINDOW = 50;    // frames per verdict
  const SLOW = 0.0215;  // a typical frame longer than this misses 60 a second often enough to notice

  const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

  // settings() returns the saved graphics object, which is changed in place; save() stores it.
  function create(settings, save, now = Date.now) {
    let level = null, foundFor = 0, warm = 0, strikes = 0, frames = [], fps = 0;
    let from = null;  // { level, typical } when Auto began stepping down
    let held = false; // the frame rate is limited by something other than the picture
    const auto = () => settings().mode === 'auto';
    let wasAuto = auto();

    // Low power mode on a phone holds every page to 30 frames a second. That looks
    // like a picture too heavy to draw, except that drawing less changes nothing.
    const limited = (typical) => from && typical > 0.031 && typical < 0.036 && Math.abs(typical - from.typical) < 0.002;

    function start(area) {
      from = null; held = false; foundFor = area;
      const s = settings();
      if (s.area && Math.abs(s.area - area) / area < 0.25 && LEVELS.includes(s.level)) {
        level = now() - (s.at || 0) > RETRY_AFTER ? LEVELS[Math.min(2, LEVELS.indexOf(s.level) + 1)] : s.level;
      } else level = 'high';
    }
    function remember() { Object.assign(settings(), { level, area: foundFor, at: now() }); save(); }

    return {
      get level() { return auto() ? level || 'high' : settings().mode; },
      get spec() { return SPEC[this.level] || SPEC.high; },
      get fps() { return fps; },
      // Forget the last few frames: the picture was paused, resized or just appeared.
      rest() { warm = 0; frames = []; strikes = 0; },
      // Feeds one frame's length in seconds and the window's area. Drops a level
      // after two slow windows in a row.
      frame(seconds, area) {
        if (!foundFor || Math.abs(area - foundFor) / foundFor > 0.25) { start(area); this.rest(); }
        if (seconds > 0.4) { this.rest(); return; } // the tab was away
        if (auto() !== wasAuto) { wasAuto = auto(); if (wasAuto) start(area); this.rest(); }
        warm += seconds;
        if (warm < WARM_UP) return;
        frames.push(seconds);
        if (frames.length < WINDOW) return;
        const typical = median(frames);
        fps = Math.round(1 / typical);
        frames = [];
        if (!auto()) return;
        if (held) { if (typical < 0.028) held = false; else return; }
        strikes = typical > SLOW ? strikes + 1 : 0;
        if (strikes < 2) return;
        const i = LEVELS.indexOf(level);
        if (i > 0) {
          if (!from) from = { level, typical };
          level = LEVELS[i - 1]; remember();
        } else if (limited(typical)) { // Low was no faster, so the picture was never the reason
          level = from.level; from = null; held = true; remember();
        }
        this.rest();
      },
    };
  }

  // Canvas pixels per CSS pixel for a window of w by h. Can go below 1 on a huge screen.
  const pixelRatio = (spec, w, h, device = 1) => Math.min(spec.sharp, device, Math.sqrt(spec.pixels / (w * h)));

  return { LEVELS, DEFAULTS, SPEC, create, pixelRatio };
})();
