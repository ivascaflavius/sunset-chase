/* =========================================================================
   SUNSET CHASE — world.js
   Everything outside the car: a seeded, segment-based road with hills,
   corners, tunnels, bridges and route forks, plus sky, zones and weather.

   The road is built in "stages". Each stage is one zone long and begins at a
   fork: the road splits, the player's side of the road decides the zone, and
   the rest of that stage is then generated to suit it.
   ========================================================================= */

const World = (() => {
  const { clamp, lerp, smooth, rgb, mix, css, lit, rng, hash, weighted, canvas } = Util;

  // ----- Scale -------------------------------------------------------------
  const SEG = 200;            // world units per segment
  const ROAD = 1150;          // half-width of the road
  const LANES = 3;
  const DRAW = 230;           // segments drawn ahead
  const CAM_H = 850;
  const HORIZON = 0.46;       // horizon height as a fraction of the screen
  const CAR_Y = 0.92;         // where the player's wheels touch the road
  const KM = 100000;          // world units per displayed km
  const STAGE = 1000;         // segments per stage (2 km)
  const FORK_LEN = 110;       // segments over which the two roads separate
  const STUB = 260;           // segments of the next stage built before the choice
  const SPLIT = 4;            // final offset of each branch, in road half-widths
  const UNITS_PER_M = 195;    // art scale
  const GOAL = 5;             // stages to drive before reaching the ocean

  const ZONES = ['Palm Zone', 'Desert Zone', 'Meadow Zone', 'Coastal Zone', 'Nightfall Zone'];

  const RAW = {
    'Palm Zone': {
      short: 'PALM BEACH', sky: ['#1b0b3f', '#7b2577', '#ff5f6d', '#ffb36b'], ground: ['#1a4a4f', '#1d5254'], road: ['#2c2344', '#30274a'],
      rumble: ['#f3e6ee', '#e0356f'], line: '#ffe9d8', far: '#7c3a78', near: '#2a2450', city: 1, grid: 0, hills: 0.7, curves: 1,
      props: [['palm', 0.7], ['bush', 0.2], ['rock', 0.1]], density: 0.3, extra: 'lamp', landmark: 'diner', weather: [['clear', 0.45], ['rain', 0.2], ['storm', 0.35]],
    },
    'Desert Zone': {
      short: 'DESERT', sky: ['#2a0c3a', '#92305c', '#ff7a4d', '#ffd07a'], ground: ['#8a4a3c', '#935040'], road: ['#3b2838', '#402c3c'],
      rumble: ['#f5dfc0', '#b3472f'], line: '#ffe9c4', far: '#a04a5a', near: '#5a2a3e', city: 0, grid: 0, hills: 1.3, curves: 0.9,
      props: [['cactus', 0.42], ['rock', 0.25], ['drybush', 0.33]], density: 0.26, landmark: 'mesa', weather: [['clear', 0.4], ['dust', 0.6]],
    },
    'Meadow Zone': {
      short: 'MEADOWS', sky: ['#152050', '#6a4a96', '#ff8a6e', '#ffd49a'], ground: ['#23513f', '#275844'], road: ['#2a2842', '#2e2c47'],
      rumble: ['#efe9f2', '#6b9a4a'], line: '#fff2de', far: '#6a4a88', near: '#1f3a48', city: 0, grid: 0, hills: 1.7, curves: 1.15,
      props: [['tree', 0.4], ['pine', 0.36], ['bush', 0.24]], density: 0.42, landmark: 'windmill', weather: [['clear', 0.35], ['rain', 0.1], ['fog', 0.3], ['storm', 0.25]],
    },
    'Coastal Zone': {
      short: 'COAST ROAD', sky: ['#0d1c52', '#5a3f9a', '#ff6f8b', '#ffc98a'], ground: ['#2d4a5c', '#315163'], road: ['#262844', '#2a2c49'],
      rumble: ['#f0eef6', '#2f8fc0'], line: '#f4f2ff', far: '#5f4a92', near: '#25305e', city: 0, grid: 0, hills: 0.7, curves: 1.2, water: true,
      props: [['palm', 0.45], ['rock', 0.35], ['bush', 0.2]], density: 0.28, landmark: 'lighthouse', weather: [['clear', 0.45], ['fog', 0.3], ['storm', 0.25]],
    },
    'Nightfall Zone': {
      short: 'NEON CITY', sky: ['#070020', '#2a0f5c', '#8a2a8c', '#ff5fa0'], ground: ['#140c2c', '#170f33'], road: ['#19142c', '#1c1731'],
      rumble: ['#2de2e6', '#ff3ea5'], line: '#d8f8ff', far: '#3c1c6c', near: '#170c38', city: 1, grid: 1, hills: 0.5, curves: 1,
      props: [['tower', 0.8], ['billboard', 0.2]], density: 0.2, extra: 'lamp', landmark: 'ferris', weather: [['clear', 0.4], ['rain', 0.25], ['storm', 0.35]],
    },
  };
  const COLOR_KEYS = ['sky', 'ground', 'road', 'rumble'];
  const THEMES = {};
  Object.entries(RAW).forEach(([name, t]) => {
    const o = { ...t, name, hazeHex: t.sky[2], water: t.water ? 1 : 0 };
    COLOR_KEYS.forEach((k) => { o[k] = t[k].map(rgb); });
    ['line', 'far', 'near'].forEach((k) => { o[k] = rgb(t[k]); });
    THEMES[name] = o;
  });
  function blendTheme(a, b, t) {
    if (t >= 1 || a === b) return b;
    const o = {};
    COLOR_KEYS.forEach((k) => { o[k] = a[k].map((c, i) => mix(c, b[k][i], t)); });
    ['line', 'far', 'near'].forEach((k) => { o[k] = mix(a[k], b[k], t); });
    ['city', 'grid', 'water'].forEach((k) => { o[k] = lerp(a[k], b[k], t); });
    return o;
  }

  // ----- State ---------------------------------------------------------------
  let segs = [], first = 0; // segs[i] is global segment first + i
  let seed = 1;
  let stage = 0;            // stage the player is in
  let side = 0;             // branch taken at the current stage's fork (-1 / 1)
  let route = [];           // zone names driven so far
  let choice = null;        // { left, right } for the upcoming fork
  let sinceCommit = 99;     // seconds since the last fork
  let themeA, themeB, themeT = 1;
  let cornerId = 0;
  let time = 0, hillScroll = 0, swayX = 0, pitch = 0, tunnelIn = 0;
  let weather = 'clear', prevWeather = 'clear', weatherT = 1, weatherSlot = -1, weatherHeld = false;
  let bolt = null, boltTimer = 3, rainbow = 0, gust = 0, dustX = 0;
  let events = []; // things the game should react to: { name, ... }
  const effects = { wet: 0, storm: 0, dust: 0, fog: 0, gust: 0 }; // what the weather does to driving
  let clouds = [], stars = [], city = [], birds = null, comet = null, eventTimer = 8;

  const seg = (i) => segs[i - first];
  const end = () => first + segs.length;
  const stageStart = (s) => s * STAGE;

  // ----- Road building ---------------------------------------------------------
  let penY = 0;
  function add(curve, y, corner) {
    segs.push({ i: end(), stage: 0, curve, y, sprites: [], split: 0, fork: false, tunnel: 0, bridge: 0, water: 0, corner: corner || 0 });
    penY = y;
  }
  // One stretch of road: ease into a curve, hold it, ease out, over a hill.
  function stretch(limit, enter, hold, leave, curve, rise) {
    const y0 = penY, n = enter + hold + leave;
    const id = Math.abs(curve) > 1.6 ? ++cornerId : 0;
    for (let i = 0; i < n && end() < limit; i++) {
      let c = curve;
      if (i < enter) c = curve * smooth(i / enter);
      else if (i >= enter + hold) c = curve * (1 - smooth((i - enter - hold) / leave));
      add(c, y0 + rise * smooth(i / n), id);
    }
  }

  // The start of a stage is the same whichever way the player will turn.
  function buildStub(s) {
    const r = rng(hash(seed, s, 11));
    const a = stageStart(s);
    if (s === 0) stretch(a + STUB, 60, 60, 60, 0, 0);
    else stretch(a + FORK_LEN + 10, FORK_LEN, 5, 5, 0, 0);
    while (end() < a + STUB) stretch(a + STUB, 30, 40, 30, (r() - 0.5) * 3, (r() - 0.5) * 900);
    for (let i = a; i < end(); i++) {
      const g = seg(i);
      g.stage = s;
      if (s > 0) { g.fork = true; g.split = SPLIT * smooth((i - a) / FORK_LEN); }
    }
  }

  function buildRest(s, theme) {
    const r = rng(hash(seed, s, 23, ZONES.indexOf(theme.name)));
    const a = stageStart(s), stop = a + STAGE, calm = stop - 130;
    const from = end();
    const hard = Math.min(1, s / 7);
    while (end() < calm) {
      const roll = r(), sign = r() < 0.5 ? -1 : 1;
      const mag = (2.1 + r() * 1.3 + hard * 2) * theme.curves;
      const rise = (r() < 0.55 ? (r() < 0.5 ? -1 : 1) * (900 + r() * 1700) * theme.hills : 0);
      if (roll < 0.26) stretch(calm, 20, 20 + r() * 40, 20, 0, rise);
      else if (roll < 0.72) stretch(calm, 30, 40 + r() * 60, 30, sign * mag, rise);
      else { // S-bend
        stretch(calm, 24, 26, 24, sign * mag * 1.15, rise * 0.5);
        stretch(calm, 24, 26, 24, -sign * mag * 1.15, -rise * 0.5);
      }
    }
    stretch(stop, 40, 50, 40, 0, 0);
    while (end() < stop) add(0, penY, 0);
    for (let i = from; i < end(); i++) { seg(i).stage = s; seg(i).split = s > 0 ? SPLIT : 0; }

    // Set pieces
    if (theme.name === 'Coastal Zone') {
      for (let i = a + 130; i < stop; i++) seg(i).water = 1;
      for (let i = a + 470; i < a + 660; i++) seg(i).bridge = 1;
    }
    const tunnelAt = { 'Nightfall Zone': 420, 'Meadow Zone': 560, 'Desert Zone': 640 }[theme.name];
    if (tunnelAt) for (let i = a + tunnelAt; i < a + tunnelAt + 120; i++) seg(i).tunnel = 1;
  }

  // ----- Scenery -----------------------------------------------------------------
  function put(i, type, sd, off, r, extra) {
    const g = seg(i);
    if (g) g.sprites.push({ type, side: sd, off, v: Math.floor(r() * Sprites.DEFS[type].n), s: 0.8 + r() * 0.45, flip: r() < 0.5, ...extra });
  }
  // sides: which roadside(s) to dress. fresh: fade the props in as they appear.
  function dress(from, to, theme, sides, fresh) {
    const r = rng(hash(seed, from, ZONES.indexOf(theme.name), sides.length));
    const haze = theme.hazeHex;
    for (let i = from; i < to; i++) {
      const g = seg(i);
      if (!g || g.tunnel) continue;
      const x = { haze, fresh };
      for (const sd of sides) {
        const sea = (g.water && sd > 0) || g.bridge;
        const inFork = g.fork && i - stageStart(g.stage) < FORK_LEN + 20;
        if (i % 8 === 0) put(i, 'post', sd, 1.13, r, { ...x, s: 1, v: 0 });
        if (g.bridge) continue;
        if (theme.extra && i % 26 === 0 && !inFork) put(i, theme.extra, sd, 1.42, r, { ...x, s: 1, flip: sd > 0 });
        if (sea) continue;
        if (Math.abs(g.curve) > 2.4 && i % 9 === 4 && Math.sign(g.curve) === -sd) put(i, 'chevron', sd, 1.35, r, { ...x, s: 1, flip: g.curve < 0 });
        if (r() < theme.density) {
          const type = weighted(theme.props, r());
          const wide = Sprites.DEFS[type].w / ROAD / 2;
          put(i, type, sd, 1.3 + wide + Math.pow(r(), 1.6) * 4.5, r, type === 'billboard' ? { ...x, flip: false } : x); // never mirror lettering
        }
        if (r() < 0.006) put(i, 'billboard', sd, 2.3, r, { ...x, s: 1, flip: false });
      }
    }
  }
  function landmark(s, theme) {
    const r = rng(hash(seed, s, 77));
    const wide = Sprites.DEFS[theme.landmark].w / ROAD / 2;
    const n = theme.landmark === 'mesa' ? 6 : 1;
    for (let k = 0; k < n; k++) {
      const sd = theme.water ? -1 : k % 2 ? 1 : -1;
      put(stageStart(s) + 330 + k * 90, theme.landmark, sd, 1.7 + wide + k * 0.4, r, { haze: theme.hazeHex, s: 1, flip: false });
    }
  }

  // ----- Stages and forks -----------------------------------------------------------
  function pickChoice(s) {
    if (s === GOAL) return { left: 'Coastal Zone', right: 'Coastal Zone', goal: true }; // every route ends at the sea
    const r = rng(hash(seed, s, 5));
    const pool = ZONES.filter((z) => z !== route[route.length - 1]);
    const left = pool.splice(Math.floor(r() * pool.length), 1)[0];
    return { left, right: pool[Math.floor(r() * pool.length)] };
  }
  function prepareNext() {
    choice = pickChoice(stage + 1);
    buildStub(stage + 1);
    const a = stageStart(stage + 1);
    dress(a, end(), THEMES[choice.left], [-1], false);
    dress(a, end(), THEMES[choice.right], [1], false);
    [choice.left, choice.right].forEach((z) => warm(THEMES[z]));
  }
  function warm(t) {
    const types = [...t.props.map((p) => p[0]), 'post', 'chevron', t.landmark, 'billboard'];
    if (t.extra) types.push(t.extra);
    types.forEach((type, i) => setTimeout(() => Sprites.warm([type], t.hazeHex), i * 60));
  }

  function reset(newSeed) {
    seed = newSeed >>> 0;
    segs = []; first = 0; penY = 0; stage = 0; side = 0; cornerId = 0;
    route = [ZONES[0]];
    const t = THEMES[ZONES[0]];
    themeA = themeB = t; themeT = 1; sinceCommit = 99;
    weather = prevWeather = 'clear'; weatherT = 1; weatherSlot = -1; weatherHeld = false;
    bolt = null; rainbow = 0; gust = 0; events = [];
    hillScroll = 0; swayX = 0; pitch = 0; tunnelIn = 0;
    buildStub(0);
    buildRest(0, t);
    dress(12, STAGE, t, [-1, 1], false);
    landmark(0, t);
    prepareNext();
    makeSky();
  }

  // Called when the player drives past the fork; laneX decides the branch.
  function commit(laneX) {
    side = laneX < 0 ? -1 : 1;
    const zone = side < 0 ? choice.left : choice.right;
    stage++;
    route.push(zone);
    const t = THEMES[zone];
    themeA = blendTheme(themeA, themeB, themeT); themeB = t; themeT = 0; sinceCommit = 0;
    const a = stageStart(stage), stubEnd = end();
    // Beyond the split, the far side of the road now belongs to this zone too.
    for (let i = a + FORK_LEN; i < stubEnd; i++) seg(i).sprites = seg(i).sprites.filter((s) => s.side === side);
    penY = segs[segs.length - 1].y;
    buildRest(stage, t);
    dress(a + FORK_LEN, stubEnd, t, [-side], true);
    dress(stubEnd, a + STAGE, t, [-1, 1], false);
    landmark(stage, t);
    prepareNext();
    // Scenery of zones you can't see or reach any more is let go
    Sprites.keep([...route.slice(-2), choice.left, choice.right].map((z) => THEMES[z].hazeHex));
    const cut = a - 40 - first;
    if (cut > 0) { segs.splice(0, cut); first += cut; }
    return zone;
  }

  // ----- Queries used by the game ----------------------------------------------------
  function yAt(d) {
    const f = d / SEG, i = Math.floor(f), g = seg(i), h = seg(i + 1) || g;
    return g ? lerp(g.y, h.y, f - i) : 0;
  }
  const at = (d) => seg(Math.floor(d / SEG)) || segs[0];
  const splitAt = (d) => {
    const f = d / SEG, i = Math.floor(f), g = seg(i), h = seg(i + 1) || g;
    return g && g.stage === stage ? lerp(g.split, h.stage === g.stage ? h.split : g.split, f - i) : 0;
  };
  const forkDist = () => stageStart(stage + 1) * SEG;

  // ----- Update ------------------------------------------------------------------------
  function update(dt, dist, unitsPerSec) {
    time += dt; sinceCommit += dt;
    themeT = Math.min(1, themeT + dt / 3.5);
    const g = at(dist);
    hillScroll += g.curve * unitsPerSec * dt * 0.0011;
    swayX += (-g.curve * 0.012 - swayX) * Math.min(1, dt * 1.2);
    const slope = (yAt(dist + 5000) - yAt(dist)) / 5000;
    pitch += (clamp(slope, -0.2, 0.2) * 0.22 - pitch) * Math.min(1, dt * 2);
    tunnelIn += ((g.tunnel ? 1 : 0) - tunnelIn) * Math.min(1, dt * 6);

    updateWeather(dt, dist);
    eventTimer -= dt;
    if (eventTimer <= 0) {
      if (Math.random() < 0.6) birds = { x: -0.1, y: 0.12 + Math.random() * 0.14, n: 5 + Math.floor(Math.random() * 4) };
      else comet = { x: 0.3 + Math.random() * 0.6, y: 0.03 + Math.random() * 0.1, t: 0 };
      eventTimer = 12 + Math.random() * 16;
    }
    if (birds) { birds.x += dt * 0.05; if (birds.x > 1.2) birds = null; }
    if (comet) { comet.t += dt; if (comet.t > 0.9) comet = null; }
  }
  // Two chances of weather per stage, decided by the road's seed and where you
  // are, so everyone driving the daily road meets the same storms.
  function updateWeather(dt, dist) {
    weatherT = Math.min(1, weatherT + dt / 7); // builds up slowly enough to see coming
    const slot = Math.floor((dist / SEG - 150) / (STAGE / 2));
    if (slot !== weatherSlot && !weatherHeld) {
      weatherSlot = slot;
      let next = slot < 1 ? 'clear' : weighted(themeB.weather, rng(hash(seed, slot, 61))());
      if (weather === 'storm') next = 'clear'; // a storm always breaks
      if (next !== weather) {
        if (weather === 'storm') { rainbow = 20; events.push({ name: 'cleared' }); } else if (next !== 'clear') events.push({ name: next });
        prevWeather = weather; weather = next; weatherT = 0;
      }
    }
    const open = 1 - tunnelIn;
    effects.storm = wx('storm') * open; effects.dust = wx('dust') * open; effects.fog = wx('fog') * open;
    effects.wet = Math.min(1, wx('rain') * 0.5 + wx('storm')) * open;
    gust = Math.sin(time * 0.83) * 0.6 + Math.sin(time * 1.9 + 2) * 0.4 + Math.sin(time * 0.31 + 1) * 0.3;
    effects.gust = gust * effects.dust;
    dustX += (gust * 1.1 + Math.sign(gust) * 0.25) * dt;
    rainbow = Math.max(0, rainbow - dt);

    if (bolt && (bolt.t += dt) > 0.7) bolt = null;
    if (effects.storm > 0.55 && (boltTimer -= dt) <= 0) {
      boltTimer = 3.5 + Math.random() * 5;
      const x = 0.12 + Math.random() * 0.76, far = Math.random(), pts = [[x, 0]];
      for (let i = 1; i <= 9; i++) pts.push([pts[i - 1][0] + (Math.random() - 0.5) * 0.045, i / 9]);
      const k = 3 + Math.floor(Math.random() * 3), fork = [pts[k]], dir = Math.random() < 0.5 ? -1 : 1;
      for (let i = 1; i <= 3; i++) fork.push([fork[i - 1][0] + dir * (0.012 + Math.random() * 0.03), pts[k][1] + i * 0.09]);
      bolt = { t: 0, pts, fork, power: 1 - far * 0.5 };
      events.push({ name: 'lightning', delay: 0.35 + far * 1.5, power: 1 - far * 0.6, pan: (x - 0.5) * 1.4 });
    }
  }
  const wx = (k) => (weather === k ? weatherT : 0) + (prevWeather === k && weather !== k ? 1 - weatherT : 0);

  // ----- Sky ------------------------------------------------------------------------------
  function makeSky() {
    const r = rng(hash(seed, 99));
    clouds = Array.from({ length: 7 }, (_, i) => ({ x: r() * 1.3, y: 0.14 + r() * 0.5, s: 0.16 + r() * 0.2, v: 0.0015 + r() * 0.003, img: cloudShape(hash(seed, i, 41)) }));
    stars = Array.from({ length: 130 }, () => [r(), Math.pow(r(), 1.4) * 0.85, 0.5 + r() * 1.1, r() * 7]);
    city = Array.from({ length: 34 }, (_, i) => {
      const u = (i / 33) * 2 - 1, h = (0.25 + r() * 0.75) * (1 - Math.abs(u) * 0.72);
      const win = [];
      for (let k = 0; k < 16; k++) if (r() < 0.5) win.push([0.12 + (k % 3) * 0.3, 0.06 + Math.floor(k / 3) * 0.16]);
      return { u, w: 0.012 + r() * 0.016, h, win, spire: r() < 0.25 };
    });
  }
  // White-on-transparent cloud: flat base, billowing top. Tinted when drawn.
  function cloudShape(s) {
    const r = rng(s), W = 420, H = 130, c = canvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#fff';
    for (let i = 0; i < 46; i++) {
      const u = r() * 2 - 1, k = 1 - u * u, rad = (9 + r() * 25) * (0.4 + k * 0.8);
      x.beginPath(); x.ellipse(W / 2 + u * W * 0.42, H * 0.74 - r() * k * H * 0.36, rad * 1.7, rad * 0.8, 0, 0, 7); x.fill();
    }
    x.globalCompositeOperation = 'destination-out';
    const g = x.createLinearGradient(0, H * 0.7, 0, H * 0.98);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
    x.fillStyle = g; x.fillRect(0, H * 0.7, W, H);
    return c;
  }
  // Clouds take the sky's colours. The sky changes slowly, so only one cloud is
  // re-tinted per frame instead of all of them.
  let tintNext = 0;
  function tintCloud(c, sky, rain) {
    if (!c.tinted) c.tinted = canvas(420, 130);
    const x = c.tinted.getContext('2d');
    x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, 420, 130); x.drawImage(c.img, 0, 0);
    x.globalCompositeOperation = 'source-in';
    const g = x.createLinearGradient(0, 20, 0, 115), low = c.y / 0.64;
    g.addColorStop(0, css(mix(mix(sky[1], sky[0], 0.3), [70, 74, 100], rain * 0.6)));
    g.addColorStop(0.55, css(mix(mix(sky[1], sky[2], 0.35 + low * 0.3), [90, 92, 120], rain * 0.6)));
    g.addColorStop(1, css(mix(mix(sky[2], sky[3], low), [120, 110, 135], rain * 0.7)));
    x.fillStyle = g; x.fillRect(0, 0, 420, 130);
  }
  function drawClouds(ctx, S, w, hy, sky, rain) {
    tintNext = (tintNext + 1) % clouds.length;
    clouds.forEach((c, i) => {
      if (!c.tinted || i === tintNext) tintCloud(c, sky, rain);
      const cw = c.s * S * 3 * (1 + rain * 0.35), ch = cw * 0.24;
      const span = w + cw * 2, px = (((c.x * w + time * c.v * w + swayX * w * 0.5 - hillScroll * 3) % span) + span) % span - cw;
      ctx.globalAlpha = (0.55 + rain * 0.35) * (i < 5 || rain > 0.3 ? 1 : 0.6);
      ctx.drawImage(c.tinted, px, c.y * hy - ch / 2, cw, ch);
    });
    ctx.globalAlpha = 1;
  }

  const sunCache = {};
  const SUN_STYLES = {
    classic: ['#fff3a0', '#ffb347', '#ff4f81', '#e02a8f'], pastel: ['#fff4fb', '#ffd3e6', '#ffb0c9', '#f58fb5'],
    purple: ['#f1dcff', '#c08bff', '#7b3fe0', '#3c118a'], vaporwave: ['#ffb8ec', '#ff71ce', '#8d7bff', '#01cdfe'],
    moon: ['#ffffff', '#eef0ff', '#c3cbf2', '#97a2dc'],
  };
  function sunImage(style) {
    if (sunCache[style]) return sunCache[style];
    const R = 220, c = canvas(R * 2, R * 2), x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, R * 2);
    SUN_STYLES[style].forEach((col, i) => g.addColorStop(i / 3, col));
    x.fillStyle = g; x.beginPath(); x.arc(R, R, R - 1, 0, 7); x.fill();
    x.globalCompositeOperation = 'destination-out'; // real gaps: the sky shows through
    for (let i = 0; i < 7; i++) x.fillRect(0, R * (1.02 + i * 0.145), R * 2, R * (0.016 + i * 0.013));
    return (sunCache[style] = c);
  }

  function ridge(u, rough) {
    return 0.5 + 0.28 * Math.sin(u) + 0.16 * Math.sin(u * 2.3 + 1.7) + rough * (0.1 * Math.sin(u * 5.1 + 0.6) + 0.06 * Math.sin(u * 11.7 + 3.2));
  }
  function range(ctx, w, y, amp, scroll, freq, seedN, rough, fill, edge) {
    ctx.beginPath(); ctx.moveTo(-2, y + 2);
    for (let x = 0; x <= w + 8; x += 8) ctx.lineTo(x, y - ridge((x + scroll) * freq + seedN, rough) * amp);
    ctx.lineTo(w + 8, y + 2); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = 1.5; ctx.stroke(); }
  }

  // ----- Main render ------------------------------------------------------------------------
  const X = new Float32Array(DRAW + 2), Y = new Float32Array(DRAW + 2), K = new Float32Array(DRAW + 2), O = new Float32Array(DRAW + 2);

  // view: { dist, x, camX, depth, sun (0..1), flow (0..1), sunStyle, speed01, low, extras }
  // actors: [{ d, x, branch, draw(ctx, sx, sy, pxPerMetre, haze, road, view) }]
  // road: the way the road points there, in radians. view: how far to the side, per unit of distance.
  function render(ctx, w, h, view, actors) {
    const S = Math.min(w, h * 1.7778) / 2;
    const T = blendTheme(themeA, themeB, smooth(themeT));
    const { depth, sun } = view;
    const hy = h * (HORIZON + pitch * (1 - tunnelIn));
    const carZ = (depth * CAM_H) / (2 * (CAR_Y - HORIZON));
    const camD = view.dist - carZ;
    const camY = yAt(view.dist) + CAM_H;
    const dark = 1 - sun;
    const storm = wx('storm'), rain = Math.min(1, wx('rain') + storm), fog = wx('fog'), dust = wx('dust');
    const flash = bolt ? Math.exp(-bolt.t * 6) * bolt.power * (view.calm ? 0.25 : 1) : 0;
    const night = Math.max(Math.pow(dark, 1.4) * 0.5, (view.night || 0) * 0.62);
    const sky = T.sky.map((c, i) => mix(mix(mix(c, [8, 2, 30], night * (1 - i * 0.12)), [52, 50, 78], rain * 0.45), [190, 116, 74], dust * (0.15 + i * 0.12)));
    const haze = mix(sky[2], sky[3], 0.35);

    // --- Sky, stars, sun
    let g = ctx.createLinearGradient(0, 0, 0, hy);
    [0, 0.42, 0.8, 1].forEach((s, i) => g.addColorStop(s, css(sky[i])));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, hy + 2);
    const starA = clamp(dark * 1.3 - 0.25 + T.grid * 0.35 + (view.night || 0), 0, 1) * (1 - rain);
    if (starA > 0.02) {
      ctx.fillStyle = '#fff';
      stars.forEach(([x, y, r, p]) => { ctx.globalAlpha = starA * (0.45 + 0.45 * Math.sin(time * 1.5 + p)) * (1 - y); ctx.fillRect(x * w, y * hy, r, r); });
      ctx.globalAlpha = 1;
    }
    if (comet) {
      const cx = (comet.x - comet.t * 0.25) * w, cy = (comet.y + comet.t * 0.12) * h;
      ctx.strokeStyle = `rgba(255,255,255,${1 - comet.t})`; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + S * 0.12, cy - S * 0.058); ctx.stroke();
    }
    const sway = swayX * w;
    const R = h * 0.155 * (1 + view.flow * 0.06) * (view.low > 0 ? 1 + Math.sin(time * 6) * 0.03 * view.low : 1);
    const sx = w / 2 + sway, sy = hy + R - sun * (hy * 0.73 + R);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, hy + 1); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    g = ctx.createRadialGradient(sx, sy, R * 0.6, sx, sy, R * 4);
    const ga = (0.42 + view.flow * 0.2) * (1 - rain * 0.6);
    g.addColorStop(0, css(sky[3], ga)); g.addColorStop(0.35, css(sky[2], ga * 0.45)); g.addColorStop(1, css(sky[2], 0));
    ctx.fillStyle = g; ctx.fillRect(sx - R * 4, sy - R * 4, R * 8, R * 8);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1 - rain * 0.45 - dust * 0.25;
    ctx.drawImage(sunImage(view.sunStyle), sx - R, sy - R, R * 2, R * 2);
    ctx.restore();
    drawClouds(ctx, S, w, hy, sky, rain);
    if (rainbow > 0) drawRainbow(ctx, w * 0.5 + sway, hy, S);
    if (bolt && bolt.t < 0.4) drawBolt(ctx, w, hy);
    if (birds) {
      ctx.strokeStyle = css(mix(sky[0], [0, 0, 0], 0.5)); ctx.lineWidth = 1.6;
      for (let i = 0; i < birds.n; i++) {
        const bx = (birds.x - Math.abs(i - 2) * 0.018) * w, by = (birds.y + (i - 2) * 0.014) * h, f = Math.sin(time * 7 + i) * 3;
        ctx.beginPath(); ctx.moveTo(bx - 7, by - f); ctx.quadraticCurveTo(bx - 2, by - 3, bx, by); ctx.quadraticCurveTo(bx + 2, by - 3, bx + 7, by - f); ctx.stroke();
      }
    }

    // --- Distant ranges and city
    const dim = (c, k) => css(mix(mix(c, [8, 3, 26], night * 0.8), haze, k + rain * 0.1 + dust * 0.3 + fog * 0.35));
    range(ctx, w, hy, h * 0.13, hillScroll * 160 - sway, 0.0055 * (900 / S / 2 + 0.3), 0.8, 1, dim(T.far, 0.38), css(sky[3], 0.35));
    if (T.city > 0.02) {
      ctx.globalAlpha = T.city;
      city.forEach((b) => {
        const bw = b.w * S * 2, bh = b.h * h * 0.15, bx = w / 2 + sway * 0.8 + b.u * S * 0.72 - bw / 2;
        ctx.fillStyle = dim(T.near, 0.2); ctx.fillRect(bx, hy - bh, bw, bh + 2);
        if (b.spire) ctx.fillRect(bx + bw / 2 - 1, hy - bh * 1.22, 2, bh * 0.3);
        ctx.fillStyle = `rgba(255,214,150,${0.35 + dark * 0.6})`;
        b.win.forEach(([u, v]) => ctx.fillRect(bx + u * bw, hy - bh + v * bh, Math.max(1, bw * 0.13), Math.max(1, bh * 0.05)));
      });
      ctx.globalAlpha = 1;
    }
    range(ctx, w, hy, h * 0.062, hillScroll * 420 - sway, 0.009 * (900 / S / 2 + 0.3), 4.7, 0.7, dim(T.near, 0.12), css(sky[2], 0.3));

    // --- Per-distance colours (haze thickens toward the horizon)
    // Finer steps close to the car, where a change of colour would show as an edge.
    const N = 40, pal = [], tone = (n) => pal[Math.min(N, Math.floor(Math.sqrt(Math.max(0, n) / DRAW) * N))];
    const hz = (t) => clamp(Math.pow(t, 1.5) * 0.92 + fog * (1 - Math.exp(-5.5 * t)) * 0.95 + dust * (1 - Math.exp(-4 * t)) * 0.8, 0, 0.97);
    const nite = (c) => mix(c, [6, 2, 22], night * 0.75);
    for (let i = 0; i <= N; i++) {
      const k = hz((i / N) * (i / N)), c = (v, m = 1) => css(mix(nite(v), haze, k * m));
      pal.push({
        g0: c(T.ground[0]), g1: c(T.ground[1]), r0: c(T.road[0], 0.85), r1: c(T.road[1], 0.85), u0: c(T.rumble[0]), u1: c(T.rumble[1]), l: c(T.line, 0.8),
        w0: c(mix(sky[1], [24, 60, 120], 0.45)), w1: c(mix(mix(sky[1], [24, 60, 120], 0.45), sky[2], 0.16)), t0: css(mix([30, 20, 52], [10, 6, 24], k)), t1: css(mix([42, 28, 70], [14, 8, 30], k)),
        k,
      });
    }

    // --- Project segments
    const base = Math.floor(camD / SEG), pct = camD / SEG - base;
    const camW = view.camX * ROAD;
    const ps = splitAt(view.dist) * side * ROAD;
    const g0 = seg(base);
    let ax = 0, dx = -(g0 ? g0.curve : 0) * pct;
    for (let n = 0; n <= DRAW + 1; n++) {
      const s = seg(base + n);
      const z = Math.max(60, (n - pct) * SEG);
      const k = depth / z;
      X[n] = ax; K[n] = k * S;
      Y[n] = s ? hy - (s.y - camY) * k * h / 2 : hy;
      // lateral offset of the branch the player is on (or the shared road)
      O[n] = 0;
      if (s) {
        if (s.stage === stage) O[n] = s.split * side * ROAD;
        else if (s.stage > stage) O[n] = (stage > 0 ? SPLIT : 0) * side * ROAD;
      }
      ax += dx; dx += s ? s.curve : 0;
    }
    const sxAt = (n, wx0) => w / 2 + (X[n] + wx0 + O[n] - ps - camW) * K[n];

    // Which roads exist at segment n: [offset from O, alpha]
    const away = smooth(sinceCommit / 2);
    const branches = (s) => {
      if (!s.fork) return null;
      if (s.stage > stage) return [-s.split * ROAD, s.split * ROAD];
      const past = Math.max(0, s.i - stageStart(s.stage) - FORK_LEN * 0.6);
      return [0, -side * (2 * s.split * ROAD + past * past * 2.4 * away)];
    };

    // --- Actors bucketed by segment
    const buckets = new Map();
    actors.forEach((a) => {
      const n = Math.floor(a.d / SEG) - base;
      if (n < 0 || n >= DRAW) return;
      if (!buckets.has(n)) buckets.set(n, []);
      buckets.get(n).push(a);
    });
    buckets.forEach((l) => l.sort((a, b) => b.d - a.d));

    const quad = (x1, y1, x2, y2, x3, y3, x4, y4, c) => {
      ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4); ctx.closePath(); ctx.fill();
    };

    ctx.fillStyle = pal[N].g0; ctx.fillRect(0, hy, w, h - hy);

    // --- Far to near, so nearer hills, walls and scenery cover what's behind
    let top = DRAW; // far edge of the road not yet painted
    for (let n = DRAW - 1; n >= -1; n--) {
      if (n >= 0) {
        const s = seg(base + n);
        if (s) drawSegment(n, s);
      }
      const late = buckets.get(n + 1); // one step late, so the road doesn't cover wheels
      if (late) late.forEach((a) => drawActor(a, n + 1));
    }

    function drawSegment(n, s) {
      const p = tone(n), i = s.i;
      // Far away many segments share one row of pixels: gather them into one strip.
      const far = top, y1 = Y[n], y2 = Y[far];
      const thin = n > 30 && !s.fork && y1 > y2 && y1 - y2 < 0.8;
      if (!thin) top = n;
      if (!thin && y1 > y2 && y2 < h) {
        const k1 = K[n], k2 = K[far];
        const roads = branches(s) || [0];
        const c1 = sxAt(n, 0), c2 = sxAt(far, 0);
        const y0 = Math.floor(y2), bh = Math.ceil(y1) - y0 + 1;
        ctx.fillStyle = (i >> 3) & 1 ? p.g0 : p.g1;
        ctx.fillRect(0, y0, w, bh);
        if (s.water || s.bridge) {
          // The sea: slow shimmer plus a glittering column under the sun
          const a = s.stage === stage ? smooth(sinceCommit / 1.5) : 1;
          const ripple = Math.sin(i * 12.9 + time * 2.2) * 0.5 + 0.5;
          ctx.globalAlpha = a;
          const e1 = c1 + ROAD * 1.5 * k1, e2 = c2 + ROAD * 1.5 * k2;
          const wc = ripple > 0.62 ? p.w1 : p.w0;
          quad(e1, y1 + 1, w + 9e3, y1 + 1, w + 9e3, y2, e2, y2, wc);
          if (s.bridge) quad(c1 - ROAD * 1.3 * k1, y1 + 1, -9e3, y1 + 1, -9e3, y2, c2 - ROAD * 1.3 * k2, y2, wc);
          if (ripple > 0.3 && sun > 0.03 && view.extras !== false) {
            ctx.fillStyle = css(sky[3]);
            const near = (y1 - hy) / h;
            for (let q = 0; q < 1 + near * 9; q++) {
              const u = Math.sin(i * 7.7 + q * 4.1), tw = Math.sin(time * 3 + i * 5.3 + q * 2.6) * 0.5 + 0.5;
              const gw = S * (0.02 + tw * 0.07) * (0.5 + near * 1.5), gx = sx + S * 0.3 + u * S * (0.08 + near * 0.35);
              ctx.globalAlpha = a * 0.6 * tw * Math.min(1, sun * 3);
              if (gx > e1) ctx.fillRect(gx, y2 + (q * 0.37 % 1) * bh, gw, Math.min(bh, 1 + near * 5));
            }
          }
          ctx.globalAlpha = 1;
        }
        if (T.grid > 0.02 && !s.water) {
          // Neon grid laid over the ground in the city
          ctx.globalAlpha = T.grid * 0.5 * (1 - p.k);
          ctx.strokeStyle = '#c23bff'; ctx.lineWidth = 1;
          ctx.beginPath();
          for (let q = -9; q <= 9; q++) { const gx = q * 1500 + Math.sign(q) * 200; if (!q) continue; ctx.moveTo(c1 + gx * k1, y1); ctx.lineTo(c2 + gx * k2, y2); }
          if (i % 6 === 0) { ctx.moveTo(0, y1); ctx.lineTo(w, y1); }
          ctx.stroke(); ctx.globalAlpha = 1;
        }
        // Surfaces first for every branch, then markings, so overlaps merge
        const rum = (i >> 2) & 1 ? p.u0 : p.u1;
        // Overlap neighbours by a pixel so no gaps show, extending the edges
        // along their own slope so they stay straight.
        const yb = y1 + 1, e1 = 1 / (y1 - y2), e2 = (y2 - y0) / (y1 - y2);
        const ca = c1 + (c1 - c2) * e1, ka = k1 + (k1 - k2) * e1, cb = c2 + (c2 - c1) * e2, kb = k2 + (k2 - k1) * e2;
        const strip = (o, a, b, col) => quad(ca + (o + a * ROAD) * ka, yb, ca + (o + b * ROAD) * ka, yb, cb + (o + b * ROAD) * kb, y0, cb + (o + a * ROAD) * kb, y0, col);
        if (s.bridge) roads.forEach((o) => strip(o, -1.32, 1.32, p.r1));
        roads.forEach((o) => strip(o, -1.09, 1.09, rum));
        roads.forEach((o) => strip(o, -1, 1, (i >> 4) & 1 ? p.r0 : p.r1));
        if (n < 150) { // one shape each: a single path for all of them measured slower
          roads.forEach((o) => {
            const merging = roads.length > 1 && s.split < 1;
            if (!merging || o === roads[0]) strip(o, -0.965, -0.935, p.l);
            if (!merging || o !== roads[0]) strip(o, 0.935, 0.965, p.l);
            if (i % 6 < 3 && !merging) for (let l = 1; l < LANES; l++) { const m = -1 + (2 * l) / LANES; strip(o, m - 0.012, m + 0.012, p.l); }
          });
          if (s.stage === stage && stageStart(stage + 1) - i < 130 && i % 26 < 9 && stage + 1) arrows(n, i, c1, c2, y1, y2, k1, k2, p);
        }
      }
      if (s.bridge) drawBridge(n, s, p);
      if (s.tunnel) drawTunnel(n, s, p);
      const roads = s.sprites.length ? branches(s) : null;
      const kh = tone(n).k;
      for (const q of s.sprites) {
        let off = q.side * q.off * ROAD;
        if (roads) off += s.stage > stage ? q.side * s.split * ROAD : (q.side === side ? 0 : (i - stageStart(s.stage) < FORK_LEN ? roads[1] : 0));
        const px = sxAt(n, off), k = K[n];
        const wide = Sprites.DEFS[q.type].w * k;
        if (px < -wide || px > w + wide || Y[n] > h * 2.2) continue;
        Sprites.draw(ctx, q.type, q.v, px, Y[n], k * q.s, q.haze, kh * 0.95, q.flip, q.fresh ? smooth(sinceCommit / 1.6) : 1);
      }
      if (s.stage > stage && i === stageStart(stage + 1)) drawGantry(n, p);
    }

    // Painted arrows on the approach to a fork
    function arrows(n, i, c1, c2, y1, y2, k1, k2, p) {
      const t = 1 - (i % 26) / 9, wd = t * 0.09 + 0.02;
      ctx.globalAlpha = 0.8;
      [-1, 1].forEach((sd) => {
        const m = sd * 0.667 + sd * (i % 26) * 0.006;
        quad(c1 + (m - wd / 2) * ROAD * k1, y1, c1 + (m + wd / 2) * ROAD * k1, y1, c2 + (m + wd / 2) * ROAD * k2, y2, c2 + (m - wd / 2) * ROAD * k2, y2, p.l);
      });
      ctx.globalAlpha = 1;
    }

    // The checkpoint gate: names both destinations
    function drawGantry(n, p) {
      const k = K[n], y = Y[n], c = sxAt(n, 0), gh = 1350 * k, W2 = ROAD * 1.28 * k;
      if (gh < 5 || y > h * 2.5) return;
      const col = css(mix([44, 26, 74], haze, p.k));
      ctx.fillStyle = col;
      ctx.fillRect(c - W2 - 45 * k, y - gh, 90 * k, gh); ctx.fillRect(c + W2 - 45 * k, y - gh, 90 * k, gh);
      ctx.fillRect(c - W2, y - gh, W2 * 2, 60 * k);
      [[-1, choice.left, '#2de2e6'], [1, choice.right, '#ff3ea5']].forEach(([sd, z, neon]) => {
        const pw = W2 * 0.94, x0 = sd < 0 ? c - W2 * 0.97 : c + W2 * 0.03, y0 = y - gh * 0.985, ph = 430 * k;
        ctx.fillStyle = '#12082a'; ctx.fillRect(x0, y0, pw, ph);
        ctx.strokeStyle = neon; ctx.lineWidth = Math.max(1, 16 * k); ctx.strokeRect(x0, y0, pw, ph);
        ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `900 italic ${Math.max(1, 175 * k)}px "Avenir Next Condensed","Arial Narrow",Arial,sans-serif`;
        ctx.fillText(choice.goal ? 'THE OCEAN' : sd < 0 ? '◀ ' + RAW[z].short : RAW[z].short + ' ▶', x0 + pw / 2, y0 + ph * 0.36, pw * 0.92);
        ctx.fillStyle = neon; ctx.font = `700 ${Math.max(1, 95 * k)}px "Avenir Next Condensed","Arial Narrow",Arial,sans-serif`;
        ctx.fillText(choice.goal ? 'FINISH' : 'CHECKPOINT', x0 + pw / 2, y0 + ph * 0.76, pw * 0.9);
      });
    }

    function drawBridge(n, s, p) {
      const k1 = K[n], k2 = K[n + 1], y1 = Y[n], y2 = Y[n + 1];
      if (y2 > h * 1.6) return;
      const c = css(mix([198, 52, 88], haze, p.k));
      [-1, 1].forEach((sd) => {
        const a = sxAt(n, sd * ROAD * 1.25), b = sxAt(n + 1, sd * ROAD * 1.25);
        quad(a, y1 - 190 * k1, b, y2 - 190 * k2, b, y2 - 145 * k2, a, y1 - 145 * k1, c);
        ctx.fillStyle = c;
        if (s.i % 2 === 0) ctx.fillRect(a - 9 * k1, y1 - 190 * k1, 18 * k1, 190 * k1);
        const u = (s.i % 48) / 48, sag = (t) => 300 + 2500 * Math.pow(Math.abs(t * 2 - 1), 2); // main cable
        ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, 34 * k1);
        ctx.beginPath(); ctx.moveTo(a, y1 - sag(u) * k1); ctx.lineTo(b, y2 - sag(u + 1 / 48) * k2); ctx.stroke();
        if (s.i % 4 === 0) { ctx.lineWidth = Math.max(0.7, 10 * k1); ctx.beginPath(); ctx.moveTo(a, y1); ctx.lineTo(a, y1 - sag(u) * k1); ctx.stroke(); }
        if (s.i % 48 === 0) ctx.fillRect(a - 70 * k1, y1 - 3000 * k1, 140 * k1, 3000 * k1);
      });
      if (s.i % 48 === 0) [2850, 2050].forEach((q) => ctx.fillRect(sxAt(n, -ROAD * 1.25), y1 - q * k1, ROAD * 2.5 * k1, 130 * k1));
    }

    function drawTunnel(n, s, p) {
      const k1 = K[n], k2 = K[n + 1], y1 = Y[n], y2 = Y[n + 1];
      const TW = 1.32 * ROAD, TH = 1500;
      const l1 = sxAt(n, -TW), l2 = sxAt(n + 1, -TW), r1 = sxAt(n, TW), r2 = sxAt(n + 1, TW);
      const t1 = y1 - TH * k1, t2 = y2 - TH * k2;
      const c = (s.i >> 2) & 1 ? p.t0 : p.t1;
      quad(l1, y1, l1, t1, l2, t2, l2, y2, c); quad(r1, y1, r1, t1, r2, t2, r2, y2, c);
      quad(l1, t1, r1, t1, r2, t2, l2, t2, p.t0);
      const lamp = (xa, xb, col, a) => { ctx.globalAlpha = a; quad(sxAt(n, xa), t1 + 1, sxAt(n, xb), t1 + 1, sxAt(n + 1, xb), t2, sxAt(n + 1, xa), t2, col); ctx.globalAlpha = 1; };
      if (s.i % 6 < 3) lamp(-170, 170, '#ffe3b0', 0.95 - p.k * 0.5);
      [[l1, l2, '#2de2e6'], [r1, r2, '#ff3ea5']].forEach(([a, b, col]) => {
        quad(a, y1 - 520 * k1, b, y2 - 520 * k2, b, y2 - 470 * k2, a, y1 - 470 * k1, col);
        ctx.globalAlpha = 0.22; quad(a, y1 - 700 * k1, b, y2 - 700 * k2, b, y2 - 290 * k2, a, y1 - 290 * k1, col); ctx.globalAlpha = 1;
      });
      const before = seg(s.i - 1);
      if (before && !before.tunnel && n > 0) { // hillside with the entrance cut out
        const m = sxAt(n, 0), BW = ROAD * 9 * k1, BH = 3300 * k1;
        ctx.fillStyle = css(mix(nite(mix(T.near, T.ground[0], 0.35)), haze, p.k));
        ctx.beginPath();
        ctx.moveTo(m - BW, y1); ctx.bezierCurveTo(m - BW * 0.6, y1 - BH * 0.4, m - BW * 0.4, y1 - BH, m, y1 - BH); ctx.bezierCurveTo(m + BW * 0.4, y1 - BH, m + BW * 0.6, y1 - BH * 0.4, m + BW, y1);
        ctx.lineTo(r1, y1); ctx.lineTo(r1, t1); ctx.lineTo(l1, t1); ctx.lineTo(l1, y1); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#ffb347'; ctx.lineWidth = Math.max(1, 60 * k1);
        ctx.beginPath(); ctx.moveTo(l1, y1); ctx.lineTo(l1, t1); ctx.lineTo(r1, t1); ctx.lineTo(r1, y1); ctx.stroke();
      }
    }

    function drawActor(a, n) {
      const f = a.d / SEG - Math.floor(a.d / SEG);
      const z = a.d - camD;
      if (z < 90) return;
      const k = (depth / z) * S, s = seg(base + n);
      if (!s) return;
      // Middle of this car's road at a segment
      const middle = (i, g) => {
        let c = X[i] + O[i];
        if (a.branch && g && g.fork) {
          if (g.stage > stage) c += a.branch * g.split * ROAD;
          else if (a.branch !== side) c += branches(g)[1];
        }
        return c;
      };
      const m0 = middle(n, s), m1 = middle(n + 1, seg(base + n + 1));
      const wxp = lerp(m0, m1, f) + a.x * ROAD - ps - camW;
      a.draw(ctx, w / 2 + wxp * k, hy - (yAt(a.d) - camY) * (k / S) * h / 2, k * UNITS_PER_M, tone(n).k, Math.atan2(m1 - m0, SEG), wxp / (z + 250));
    }

    // --- Storm gloom, lifted for a moment by each lightning flash
    if (storm > 0.02) {
      ctx.fillStyle = `rgba(10,8,32,${(0.34 * storm * (1 - tunnelIn) * (1 - flash)).toFixed(3)})`; ctx.fillRect(0, 0, w, h);
      if (flash > 0.02) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(150,150,215,${(0.2 * flash * (1 - tunnelIn)).toFixed(3)})`; ctx.fillRect(0, 0, w, h); ctx.globalCompositeOperation = 'source-over'; }
    }

    // --- Light on the road: the low sun shining back at us
    const open = 1 - tunnelIn;
    if (open > 0.05 && sun > 0.02 && view.extras !== false) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(sx, hy); ctx.scale(1, 1.5 + rain);
      g = ctx.createRadialGradient(0, 0, 0, 0, 0, S * 0.55);
      const a = (0.16 + rain * 0.16 + view.flow * 0.08) * open * Math.min(1, sun * 4);
      g.addColorStop(0, css(sky[3], a)); g.addColorStop(1, css(sky[2], 0));
      ctx.fillStyle = g; ctx.fillRect(-S * 0.55, 0, S * 1.1, S * 0.6);
      ctx.restore();
    }
    drawWeather(ctx, w, h, hy, rain * open, storm * open, fog * open, dust * open, view.speed01, sky);
    return { S, hy, scale: K, haze };
  }

  function drawRainbow(ctx, x, hy, S) {
    const a = Math.min(1, rainbow / 4, (15 - rainbow) / 4) * 0.42;
    if (a <= 0) return;
    ctx.save();
    ctx.lineWidth = S * 0.021;
    ['#ff5d6c', '#ff9f4a', '#ffe36b', '#6be39a', '#5cc8ff', '#a58bff'].forEach((c, i) => {
      ctx.globalAlpha = a; ctx.strokeStyle = c;
      ctx.beginPath(); ctx.arc(x, hy + S * 0.16, S * (0.86 - i * 0.02), Math.PI, 0); ctx.stroke();
    });
    ctx.restore();
  }
  function drawBolt(ctx, w, hy) {
    const line = (p) => { ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * hy) : ctx.moveTo(x * w, y * hy))); ctx.stroke(); };
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - bolt.t / 0.4) * bolt.power; ctx.lineJoin = 'round';
    [['rgba(150,140,255,0.28)', 13], ['rgba(200,195,255,0.6)', 5], ['#ffffff', 2]].forEach(([c, lw]) => {
      ctx.strokeStyle = c; ctx.lineWidth = lw; line(bolt.pts); ctx.lineWidth = lw * 0.55; line(bolt.fork);
    });
    ctx.restore();
  }

  function drawWeather(ctx, w, h, hy, rain, storm, fog, dust, sp, sky) {
    if (fog > 0.02) {
      const g = ctx.createLinearGradient(0, hy - h * 0.1, 0, hy + h * 0.16), c = mix(sky[2], [235, 225, 240], 0.45);
      g.addColorStop(0, css(c, 0)); g.addColorStop(0.55, css(c, 0.4 * fog)); g.addColorStop(1, css(c, 0));
      ctx.fillStyle = g; ctx.fillRect(0, hy - h * 0.1, w, h * 0.26);
    }
    if (rain > 0.02) {
      ctx.strokeStyle = `rgba(200,215,255,${0.32 * rain})`; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let i = 0; i < 110 * rain + 120 * storm; i++) {
        const f1 = Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1, f2 = Math.abs(Math.sin(i * 78.233) * 12543.1) % 1;
        const z = 0.5 + ((i * 37) % 50) / 50, ry = ((f1 * 1.1 + time * (1.5 + z)) % 1.1) * h, rx = f2 * w, u = (rx / w - 0.5) * sp * 46 * z;
        ctx.moveTo(rx, ry); ctx.lineTo(rx + u, ry + 20 * z);
      }
      ctx.stroke();
    }
    if (dust > 0.02) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, `rgba(206,124,74,${0.2 * dust})`); g.addColorStop(hy / h, `rgba(214,136,84,${0.42 * dust})`); g.addColorStop(1, `rgba(196,112,66,${0.12 * dust})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // Grains blow the way the gust is pushing the car
      ctx.strokeStyle = `rgba(255,214,164,${0.36 * dust})`; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = 0; i < 80 * dust; i++) {
        const x = ((((i * 0.7548 + dustX * (0.6 + (i % 5) * 0.16)) % 1.2) + 1.2) % 1.2) * w - w * 0.1, y = ((i * 0.618) % 1) * h;
        ctx.moveTo(x, y); ctx.lineTo(x + gust * 62, y + 2);
      }
      ctx.stroke();
    }
  }

  return {
    reset, update, render, commit, yAt, at, forkDist, warm: () => warm(THEMES[ZONES[0]]),
    get choice() { return choice; }, get stage() { return stage; }, get side() { return side; }, get route() { return route; },
    get zone() { return route[route.length - 1]; }, get inTunnel() { return tunnelIn; }, get weather() { return effects; },
    drain() { const e = events; events = []; return e; }, // hands over what happened since last time
    shortName: (z) => RAW[z].short, forceWeather(k) { prevWeather = weather; weather = k; weatherT = 1; weatherHeld = true; }, GOAL,
    ZONES, SEG, KM, ROAD, LANES, DRAW, STAGE, UNITS_PER_M,
  };
})();
