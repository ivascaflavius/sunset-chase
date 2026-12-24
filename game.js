/* =========================================================================
   SUNSET CHASE — game.js
   The driving model, traffic, the sun, scoring, missions, the daily ghost,
   and the main loop that ties the other modules together.

   The idea: your speed holds the sun up. Cruise and it sinks slowly, boost
   and you catch up with it, slow down and it drops. Skilful driving fills
   the boost. Reach the ocean before dark, then see how far the night goes.
   ========================================================================= */

(function () {
  const { clamp, lerp, rng, hash } = Util;

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let W = 0, H = 0, dpr = 1;
  let redraw = true; // the picture was lost or its settings changed: draw it once, even while paused

  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    dpr = Quality.pixelRatio(quality.spec, W, H, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    CarArt.setBudget(quality.spec.cars);
    level = quality.level; redraw = true;
  }
  const graphics = () => UI.getSave().settings.graphics;
  let quality, level; // set up once the saved settings are loaded, at the end of this file
  window.addEventListener('resize', () => { resize(); quality.rest(); });

  // ----- Tuning ---------------------------------------------------------------
  const DT = 1 / 60;
  const UNITS = 6200;          // world units per second at speed 1
  const KMH = 230;             // shown at speed 1
  const START_D = World.SEG * 14;
  const CAR_LEN = 820;         // world units
  const HALF = 0.155;          // player's half-width, in road half-widths
  const NEAR = 0.2;            // clearance that still counts as a near miss
  // How fast the sun moves, per second, at different speeds
  const SUN = {
    start: 0.8,
    sink: 0.016, sinkPerStage: 0.0035, sinkMax: 0.045, // at cruising speed
    slow: 0.075,                                       // when crawling
    rise: 0.05,                                        // at full boost
    lastLight: 8, saved: 0.06,                         // seconds to recover, and how high counts as recovered
  };
  // How much boost each bit of skill earns (the bar holds 1)
  const EARN = { near: 0.08, razor: 0.13, corner: 0.1, drift: 0.2, pass: 0.012, checkpoint: 0.4 };
  const PER_WIDTH = World.ROAD / UNITS;
  const RESTLESS = { truck: 0, van: 0.5, sedan: 1, coupe: 1.3, taxi: 2.6 }; // how often each type changes lane
  const LANE_X = [-0.667, 0, 0.667];

  const SUN_UNLOCKS = [[0, 'classic'], [15, 'pastel'], [40, 'purple'], [80, 'vaporwave']];
  const sunStyle = (km) => SUN_UNLOCKS.reduce((s, u) => (km >= u[0] ? u[1] : s), 'classic');

  // ----- State ------------------------------------------------------------------
  let state = 'menu'; // menu | drive | pause | arrive | ending | over
  let mode = 'free';  // free | daily
  let runSeed = 1;
  let R = null;       // everything about the current run
  let traffic = [], puffs = [];
  let trafficRng = Math.random, nextSpawn = 0;
  let camX = 0, depth = 0.84, shake = 0, clock = 0, flash = 0;
  let prev = { d: 0, x: 0, camX: 0, yaw: 0 };

  function newRun(seed) {
    runSeed = seed >>> 0;
    World.reset(runSeed);
    trafficRng = rng(hash(runSeed, 1234));
    traffic = []; puffs = []; nextSpawn = START_D + 15000;
    const save = UI.getSave();
    R = {
      car: save.settings.car, stats: CarArt.PLAYER_CARS[save.settings.car].stats,
      d: START_D, x: 0, v: 0.35, lat: 0, head: 0, aim: 0, yaw: 0, roll: 0, slot: {}, drift: 0, driftTime: 0, boost: 0.35, boosting: false, wheel: 0, dirt: false,
      sun: SUN.start, flow: 0, time: 0, score: 0, combo: 1, comboT: 0, safe: 0, endT: 0, corner: 0, cornerClean: true,
      lost: { crash: 0, dirt: 0, slow: 0 }, hurt: 0, trend: 0, last: 0, lastMax: 0, lastN: 0, arriveT: 0, won: false, night: 0, oceanTime: 0,
      n: { near: 0, pass: 0, drift: 0, corner: 0, combo: 1, boost: 0, stage: 0, clean: 0, cleanRun: 0, score: 0, crashes: 0 },
      trace: [], sides: [], traceT: 0, tip: 0, tipT: 0, steered: 0,
    };
    camX = 0; depth = 0.84; shake = 0; flash = 0;
    prev = { d: R.d, x: R.x, camX, yaw: 0 };
  }

  function start(newMode) {
    mode = newMode || mode;
    Audio_.init(); applyVolumes();
    newRun(mode === 'daily' ? UI.dailySeed() : (Math.random() * 4294967296) >>> 0);
    state = 'drive';
    Controls.clear(); setDriving(true);
    Audio_.setMode('drive'); Audio_.setZone(World.zone);
    UI.showScreen(null); UI.showHud(true, usesTouch());
    UI.zoneBanner(mode === 'daily' ? 'DAILY ROAD' : 'PALM BEACH', mode === 'daily' ? UI.dailyLabel() : 'Reach the ocean before dark');
  }
  const usesTouch = () => UI.isTouch() || Controls.device === 'touch';
  const autoGas = () => UI.getSave().settings.autoGas;
  function applyVolumes() { const s = UI.getSave().settings; Audio_.setVolumes(s.muted ? 0 : s.music, s.muted ? 0 : s.sfx); }

  function setDriving(on) { Controls.setDriving(on); document.body.classList.toggle('driving', on); if (on) keepLit(); else letDim(); }

  function pause() {
    if (state !== 'drive') return;
    state = 'pause'; setDriving(false); Audio_.setMode('pause');
    UI.showPause(R);
  }
  function resume() {
    if (state !== 'pause') return;
    state = 'drive'; Controls.clear(); setDriving(true); Audio_.setMode('drive'); UI.showScreen(null); quality.rest();
  }
  function toMenu() {
    if (state === 'pause' || state === 'arrive') finish(true); // a run you leave still counts
    state = 'menu'; setDriving(false); Audio_.setMode('menu');
    UI.showHud(false); newRun((Math.random() * 1e9) >>> 0); R.v = 0.5;
    UI.showScreen('menu');
  }

  // Keep the screen lit while driving. The browser drops this when the page is
  // hidden, so it's asked for again with every drive and resume.
  let lit = null;
  async function keepLit() {
    if (lit || !navigator.wakeLock || document.hidden) return;
    try {
      const got = await navigator.wakeLock.request('screen');
      if (state !== 'drive' || lit) { got.release(); return; }
      lit = got; got.addEventListener('release', () => { if (lit === got) lit = null; });
    } catch (e) { /* low battery, or not allowed: it dims as usual */ }
  }
  const letDim = () => { if (lit) lit.release(); };

  // ----- Rewards and penalties ------------------------------------------------------
  const gain = (boost) => { R.boost = Math.min(1, R.boost + boost); };
  function bumpCombo() {
    const before = R.combo;
    R.combo = Math.min(8, R.combo + 1); R.comboT = 5; R.n.combo = Math.max(R.n.combo, R.combo);
    if (R.combo > before) Audio_.fx('combo', R.combo);
  }
  function award(label, points, boost) {
    const p = Math.round(points * R.combo);
    R.score += p; gain(boost);
    UI.popup(label, '+' + p);
  }
  function crash(hard) {
    R.combo = 1; R.comboT = 0; R.flow = 0; R.n.cleanRun = 0; R.cornerClean = false; R.boosting = false; R.drift = 0; R.head *= 0.3;
    R.n.crashes++; R.safe = 1.3; R.hurt = 3.5; shake = hard ? 1 : 0.5;
    flash = hard ? 0.5 : 0.2;
    Audio_.fx('crash'); Controls.vibrate(hard ? [60, 30, 90] : 40);
    UI.popup(hard ? 'CRASH' : 'SCRAPE', 'combo lost', true);
    for (let i = 0; i < 16; i++) puffs.push({ x: (Math.random() - 0.5) * 1.6, y: 0.3 + Math.random() * 0.5, vx: (Math.random() - 0.5) * 5, vy: 1 + Math.random() * 3, t: 0, life: 0.4 + Math.random() * 0.3, r: 0.05, spark: true });
  }

  // ----- Traffic ------------------------------------------------------------------------
  const PAINTS = { sedan: ['#5a6bd8', '#a34ad1', '#3aa6a0', '#d8d3e6', '#c93f5e'], coupe: ['#e8764a', '#e0487e', '#4a86e0', '#8fd06a'], taxi: ['#f2b632'], van: ['#3fae94', '#d08a4a', '#8a7ae0'], truck: ['#d9d2e6', '#e8c9a8'] };
  const hardness = () => Math.min(1, R.d / (World.STAGE * World.SEG) / 6);

  function spawnTraffic() {
    const ahead = R.d + (World.DRAW - 12) * World.SEG;
    while (nextSpawn < ahead) {
      const r = trafficRng;
      const d = nextSpawn;
      nextSpawn += lerp(7600, 3100, hardness()) * (0.6 + r() * 0.8);
      const type = Util.weighted([['sedan', 0.38], ['coupe', 0.26], ['taxi', 0.1], ['van', 0.14], ['truck', 0.12]], r());
      let lane = Math.floor(r() * 3);
      const paint = PAINTS[type][Math.floor(r() * PAINTS[type].length)], v = (type === 'truck' ? 0.42 : 0.47) + r() * 0.1, roll = r();
      // Never block all three lanes so close together that you can't weave through
      const busy = new Set(traffic.filter((t) => Math.abs(t.d - d) < 3600).map((t) => t.lane));
      if (busy.size >= 2 && !busy.has(lane)) { lane = [...busy][roll < 0.5 ? 0 : 1]; if (roll < 0.45) nextSpawn += 2600; } // then leave room for the open lane to move
      if (traffic.some((t) => t.lane === lane && Math.abs(t.d - d) < 1500)) continue;
      const fork = World.forkDist();
      traffic.push({ d, x: LANE_X[lane], px: LANE_X[lane], lane, from: lane, side: 0, roll: 0, slot: {}, v, cruise: v, type, paint, half: type === 'truck' ? 0.185 : 0.15, branch: d > fork ? (roll < 0.5 ? -1 : 1) : 0, gap: 9, done: false, sig: 0, sigT: 0, moveT: 0, wait: (0.3 + roll * 5) / (RESTLESS[type] || 1), brake: false });
    }
  }

  // Seconds until you reach a car
  const reachIn = (t) => Handling.reach((t.d - R.d - CAR_LEN) / UNITS, R.v - t.v);
  const beside = (t) => t.d < R.d + CAR_LEN * 1.6 && t.d > R.d - CAR_LEN * 2.2;
  // May this car move to lane nl? Only if you'd have time to see it coming,
  // nobody is in the way, and a lane stays open.
  function laneFree(t, nl, fork) {
    if (nl < 0 || nl > 2 || Math.abs(t.d - fork) < 14000) return false;
    const elsewhere = t.branch && t.branch !== World.side && t.d < fork;
    if (elsewhere || !Handling.mayIndicate(reachIn(t))) return false;
    const used = new Set([nl]);
    for (const o of traffic) {
      if (o === t || o.branch !== t.branch) continue;
      const gap = Math.abs(o.d - t.d);
      if (gap < 2600 && (o.lane === nl || o.from === nl)) return false;
      if (gap < 3600) used.add(o.lane);
    }
    return used.size < 3;
  }

  function updateTraffic(dt) {
    spawnTraffic();
    const fork = World.forkDist();
    for (const t of traffic) {
      const before = t.d;
      const other = t.branch && t.branch !== World.side && t.d > fork - World.STAGE * World.SEG && t.d < fork; // took the other road
      t.brake = false;
      let want = t.cruise, held = false;
      for (const o of traffic) if (o !== t && Math.abs(o.x - t.x) < 0.3 && o.d > t.d && o.d - t.d < 1700 && o.branch === t.branch) { want = Math.min(want, o.v * 0.97); held = true; if (t.v > want + 0.01) t.brake = true; }
      // Don't pull level with cars in both other lanes: that would close the road
      const level = new Set(); let pace = 9;
      for (const o of traffic) if (o !== t && o.lane !== t.lane && o.branch === t.branch && o.d > t.d && o.d - t.d < 3200) { level.add(o.lane); pace = Math.min(pace, o.v); }
      if (level.size > 1) want = Math.min(want, pace * 0.95);
      t.v += (want - t.v) * Math.min(1, dt * 1.6);
      t.d += t.v * UNITS * dt;
      if (before < fork && t.d >= fork) t.branch = t.x < -0.1 ? -1 : t.x > 0.1 ? 1 : (t.wait * 100) % 2 < 1 ? -1 : 1;

      // Lane changes: indicate, then ease across. Cars stuck behind a slower one
      // look for a way round sooner; trucks stay put.
      t.px = t.x;
      const pushed = t.side;
      if (t.sig) {
        t.sigT += dt;
        if (!t.moveT) {
          const say = Handling.decide(t.sigT, t.d > R.d ? reachIn(t) : 9, beside(t));
          if (say === 'go') t.moveT = dt;
          else if (say === 'cancel') { t.sig = 0; t.lane = t.from; t.wait = 3; }
        } else {
          t.moveT += dt;
          const u = t.moveT / Handling.MOVE;
          t.x = lerp(LANE_X[t.from], LANE_X[t.lane], Handling.ease(u));
          if (u >= 1) { t.sig = 0; t.moveT = 0; t.from = t.lane; t.wait = (4 + trafficRng() * 6) / RESTLESS[t.type]; }
        }
        t.side = (t.x - t.px) / dt;
      } else t.side = 0;
      // The body leans a little against the turn, and settles again
      t.roll += (Handling.lean(World.at(t.d).curve, t.v, (t.side - pushed) / dt * 0.6) - t.roll) * Math.min(1, dt * 6);
      if (!t.sig && RESTLESS[t.type] && (World.stage > 0 || hardness() > 0.06) && reachIn(t) < Handling.FAR + 2 && (t.wait -= dt * (held ? 3 : 1)) <= 0) {
        t.wait = 0.5 + trafficRng();
        const nl = t.lane + (t.lane === 0 ? 1 : t.lane === 2 ? -1 : trafficRng() < 0.5 ? -1 : 1);
        if (laneFree(t, nl, fork)) { t.sig = Math.sign(nl - t.lane); t.sigT = 0; t.moveT = 0; t.lane = nl; }
      }
      if (other || state !== 'drive') continue;

      // Contact and near misses
      const dd = t.d - R.d, dx = t.x - R.x, reach = t.half + HALF;
      const len = t.type === 'truck' ? 1200 : 850;
      if (dd < CAR_LEN && dd > -len) {
        const gap = Math.abs(dx) - reach;
        t.gap = Math.min(t.gap, gap);
        if (gap < 0 && R.safe <= 0) {
          t.done = true;
          const behind = dd > CAR_LEN * 0.45 && R.v > t.v;
          crash(behind);
          if (behind) { R.v = t.v * 0.7; t.v = Math.min(0.8, t.v + 0.22); R.lat += -Math.sign(dx || 1) * 0.5; } else { R.v *= 0.72; R.lat = -Math.sign(dx || 1) * 1.1; }
        }
      }
      if (!t.done && dd < -len * 0.5) {
        t.done = true;
        R.n.pass++; R.score += 25 * R.combo; gain(EARN.pass);
        if (t.gap < NEAR && R.v > 0.6) {
          R.n.near++; bumpCombo();
          const razor = t.gap < 0.07, bonus = World.weather.fog > 0.5 ? 2 : 1; // passing blind pays double
          award((bonus > 1 ? 'FOG ' : '') + (razor ? 'RAZOR CLOSE' : 'NEAR MISS'), (razor ? 220 : 120) * bonus, (razor ? EARN.razor : EARN.near) * bonus);
          Audio_.fx('near', clamp(dx * 2, -0.9, 0.9)); Controls.vibrate(18);
        }
      }
    }
    traffic = traffic.filter((t) => t.d > R.d - 3000 && t.d < R.d + 60000);
  }

  // ----- Driving -----------------------------------------------------------------------------
  function drive(dt, input) {
    const s = R.stats, g = World.at(R.d), sky = World.weather;
    const hold = 1 - 0.36 * sky.wet; // tyres answer more slowly on a wet road
    const pull = g.curve * R.v * 0.66 * (g.fork ? 0.3 : 1); // corners push you wide

    // Boost
    const could = R.boost > (R.boosting ? 0 : 0.08) && R.v > 0.3 && !R.dirt;
    if (input.boost && could) {
      if (!R.boosting) { Audio_.fx('boost'); Controls.vibrate(25); }
      R.boosting = true; R.boost = Math.max(0, R.boost - (dt * 0.3) / s.boost); R.n.boost += dt;
    } else R.boosting = false;

    // Speed
    const top = s.top * (R.boosting ? 1.36 : 1);
    if (input.gas || R.boosting) R.v += (R.boosting ? 1 : 0.5) * s.accel * (1 - Math.pow(R.v / top, 2)) * dt;
    else R.v -= (0.12 + R.v * 0.12) * dt;
    if (input.brake && !R.drift) R.v -= 0.85 * input.brake * dt;

    // Drift: brake while turning, then hold the turn
    if (!R.drift && input.brake > 0.4 && Math.abs(input.steer) > 0.4 && R.v > 0.5 && !R.dirt) { R.drift = Math.sign(input.steer); R.driftTime = 0; }
    if (R.drift && (input.steer * R.drift < 0.25 || R.v < 0.42 || R.dirt)) R.drift = 0;
    if (R.drift) {
      R.driftTime += dt; R.n.drift += dt; R.v -= (0.07 - 0.045 * sky.wet) * dt; // wet roads let you slide for longer
      const good = Math.abs(g.curve) > 1.4 && Math.sign(g.curve) === R.drift ? 1 : 0.35;
      gain(EARN.drift * good * dt); R.score += 90 * good * R.combo * dt;
      if (R.driftTime > 1.1) { R.driftTime -= 1.1; if (good === 1) { bumpCombo(); award('DRIFT', 100, 0); } }
    }
    Handling.steer(R, input, { v: R.v, pull, hold, grip: s.grip, gust: sky.gust * 0.95, wet: sky.wet }, dt);

    // The dirt slows you and costs sunlight, but it's not the end
    R.dirt = Math.abs(R.x) > 1.04;
    const wall = g.tunnel || g.bridge ? 1.12 : 2.1;
    if (Math.abs(R.x) > wall) {
      R.x = Math.sign(R.x) * wall;
      if ((g.tunnel || g.bridge) && R.safe <= 0) { crash(false); R.lat = -Math.sign(R.x) * 1.3; } else R.lat *= 0.3;
    }
    if (R.dirt) { R.v -= Math.max(0, R.v - 0.4) * 1.1 * dt; R.lat += (Math.random() - 0.5) * 0.12; shake = Math.max(shake, 0.16 * R.v); R.cornerClean = false; }
    R.v = clamp(R.v, 0, 1.5);

    // Point where the nose aims, further round in a slide
    const yaw = Handling.angle(R.aim, R.v, PER_WIDTH) + R.drift * 0.2;
    R.yaw += (yaw - R.yaw) * Math.min(1, dt * (R.drift ? 8 : 18));
    R.roll += (Handling.lean(g.curve, R.v, R.aim - R.lat) - R.roll) * Math.min(1, dt * 7);
    const before = R.d;
    R.d += R.v * UNITS * dt; R.wheel += R.v * dt * 24;

    // Clean corners
    if (g.corner !== R.corner) {
      if (R.corner && R.cornerClean && R.v > 0.78) { R.n.corner++; bumpCombo(); award('CLEAN CORNER', 150, EARN.corner); Audio_.fx('good'); }
      R.corner = g.corner; R.cornerClean = true;
    }
    if (R.v < 0.7) R.cornerClean = false;

    // Checkpoint and route choice
    if (before < World.forkDist() && R.d >= World.forkDist()) {
      const lean = Math.abs(R.x) > 0.02 ? R.x : (input.steer || (Math.random() - 0.5));
      const zone = World.commit(lean);
      R.sides.push(World.side); R.n.stage++;
      Audio_.fx('checkpoint'); Controls.vibrate([20, 40, 20]);
      if (World.stage === World.GOAL && !R.won) {
        R.won = true; R.oceanTime = R.time; R.arriveT = 3; R.last = 0; R.sun = Math.max(R.sun, 0.35);
        award('YOU MADE IT', 10000, 1); UI.zoneBanner('THE OCEAN', 'You beat the sunset');
      } else {
        award('CHECKPOINT', 1000, EARN.checkpoint);
        UI.zoneBanner(World.shortName(zone), R.won ? 'Night stage ' + (World.stage - World.GOAL + 1) : `Stage ${World.stage + 1} of ${World.GOAL}`);
      }
      Audio_.setZone(R.won ? 'Nightfall Zone' : zone);
    }
  }

  // ----- The sun: your speed holds it up ------------------------------------------------
  function daylight(dt) {
    const u = R.v / R.stats.top; // 1 is this car's cruising speed
    const sink = Math.min(SUN.sinkMax, SUN.sink + SUN.sinkPerStage * World.stage);
    let rate = u > 1.02 ? lerp(-sink, SUN.rise, clamp((u - 1.02) / 0.2, 0, 1)) : -lerp(SUN.slow, sink, Util.smooth((u - 0.3) / 0.55));
    if (R.time < 4) rate = Math.max(rate, -sink); // pulling away from the start is free
    if (rate < -sink) R.lost[R.dirt ? 'dirt' : R.hurt > 0 ? 'crash' : 'slow'] += (-sink - rate) * dt;
    R.sun = clamp(R.sun + rate * dt, 0, 1);
    R.trend += (rate - R.trend) * Math.min(1, dt * 5);
    R.hurt = Math.max(0, R.hurt - dt);

    // Last light: a few seconds to boost the sun back above the horizon
    if (R.last > 0) {
      const before = Math.ceil(R.last);
      R.last -= dt;
      if (R.sun >= SUN.saved) { R.last = 0; R.sun = 0.12; award('LIGHT SAVED', 1500, 0); Audio_.fx('checkpoint'); } else if (R.last <= 0) return true;
      else if (Math.ceil(R.last) < before) Audio_.fx('tick');
    } else if (R.sun <= 0) {
      R.lastN++;
      R.last = R.lastMax = Math.max(3.5, SUN.lastLight - (R.lastN - 1) * 1.5); // less time with every rescue
      if (R.lastN === 1) R.boost = Math.max(R.boost, 0.45);
      Audio_.fx('last'); Controls.vibrate([40, 60, 40]);
    }
    return false;
  }

  const WEATHER_NOTES = { storm: ['Thunderstorm ahead', 'Slippery road, longer drifts'], rain: ['Rain ahead', 'The road is getting slippery'], dust: ['Dust storm ahead', 'Follow the tail lights, mind the gusts'], fog: ['Fog ahead', 'Near misses pay double'] };
  function weatherEvents() {
    World.drain().forEach((e) => {
      if (e.name === 'lightning') Audio_.fx('thunder', e);
      else if (state !== 'drive') return;
      else if (e.name === 'cleared') { R.sun = Math.min(1, R.sun + 0.1); gain(0.3); UI.toast('The storm has passed', 'Clear skies lift the sun'); Audio_.fx('good'); } else UI.toast(...WEATHER_NOTES[e.name]);
    });
  }

  // After the finish: roll slowly along the coast while the player decides
  function arrive() {
    state = 'arrive'; setDriving(false); Audio_.setMode('menu');
    traffic = []; R.boosting = false; R.drift = 0; R.lat = 0;
    UI.showHud(false); UI.showArrive({ time: R.oceanTime, score: Math.round(R.score) });
  }
  function intoTheNight() {
    if (state !== 'arrive') return;
    state = 'drive'; R.v = 0.6; R.sun = SUN.start; R.lastN = 0; R.safe = 2; nextSpawn = R.d + 15000;
    Controls.clear(); setDriving(true); Audio_.setMode('drive');
    UI.showScreen(null); UI.showHud(true, usesTouch());
    UI.zoneBanner('INTO THE NIGHT', 'Now keep the moon up');
  }
  function coast(dt) {
    R.v += ((World.forkDist() - R.d > 30000 ? 0.16 : 0) - R.v) * Math.min(1, dt * 0.8);
    R.x += (0 - R.x) * Math.min(1, dt); R.roll *= 1 - Math.min(1, dt * 4); R.yaw += (World.at(R.d).curve * 0.004 - R.yaw) * Math.min(1, dt * 3);
    R.d += R.v * UNITS * dt; R.wheel += R.v * dt * 24;
  }

  function step(dt) {
    clock += dt;
    prev = { d: R.d, x: R.x, camX, yaw: R.yaw };
    const live = state === 'drive';
    Controls.update(dt, autoGas());
    const input = live ? Controls.state : { steer: 0, gas: 0, brake: 0, boost: false };

    if (state === 'menu') attract(dt);
    else if (state === 'arrive') coast(dt);
    else if (state === 'over') R.v = 0;
    else drive(dt, input);
    if (state !== 'menu' && state !== 'arrive') updateTraffic(dt);

    camX += (R.x - camX) * Math.min(1, dt * 6.5);
    const wide = calm ? 0.3 : 1;
    depth += (0.86 - (0.1 * Math.min(1, R.v) + (R.boosting ? 0.15 : 0)) * wide - depth) * Math.min(1, dt * 3);
    shake = Math.max(0, shake - dt * 2.4); flash = Math.max(0, flash - dt * 1.5); R.safe = Math.max(0, R.safe - dt);
    World.update(dt, R.d, R.v * UNITS);
    weatherEvents();
    R.night += ((R.won && state !== 'over' && R.arriveT <= 0 ? (state === 'arrive' ? 0.25 : 1) : R.night) - R.night) * Math.min(1, dt * 0.5);
    smoke(dt);
    if (state === 'menu') return;

    if (live) {
      R.time += dt;
      R.score += R.v * 60 * R.combo * dt;
      if (R.comboT > 0 && (R.comboT -= dt) <= 0) R.combo = 1;
      R.flow += ((R.combo - 1) / 5 - R.flow) * Math.min(1, dt * 1.5); R.flow = clamp(R.flow, 0, 1);
      R.n.cleanRun += (R.v * UNITS * dt) / World.KM; R.n.clean = Math.max(R.n.clean, R.n.cleanRun); R.n.score = R.score;
      R.traceT += dt;
      if (R.traceT >= 0.2) { R.traceT -= 0.2; R.trace.push(Math.round(R.d), Math.round(R.x * 100) / 100); }
      UI.checkMissions(R.n, (m) => { UI.toast('Mission complete', m); Audio_.fx('mission'); });
      tips(dt, input);
      if (R.arriveT > 0) { R.safe = 1; if ((R.arriveT -= dt) <= 0) arrive(); } else if (daylight(dt)) {
        R.sun = 0; R.last = 0; state = 'ending'; R.endT = 0; setDriving(false); Audio_.fx('over'); Audio_.setMode('pause');
        UI.zoneBanner(R.won ? 'THE MOON HAS SET' : 'THE SUN HAS SET', '');
      }
    } else if (state === 'ending') {
      R.v = Math.max(0, R.v - dt * 0.35);
      if ((R.endT += dt) > 2.1) finish(false);
    }
    const g = World.at(R.d);
    Audio_.update({
      running: state === 'drive' || state === 'ending', speed: R.v, gas: input.gas, slide: R.drift ? 1 : clamp((Math.abs(R.lat) - 0.75) * 1.5, 0, 0.4),
      offroad: R.dirt ? 1 : 0, boost: R.boosting ? 1 : 0, sun: R.sun, flow: R.flow, tunnel: g.tunnel ? 1 : 0,
      rain: World.weather.wet, wind: World.weather.dust,
    });
  }

  // The menu's background drive
  function attract(dt) {
    R.v = 0.5; R.sun = 0.62; R.flow = 0.3;
    const g = World.at(R.d);
    R.yaw += (g.curve * 0.012 - R.yaw) * dt * 3;
    R.x = Math.sin(clock * 0.12) * 0.12; R.wheel += dt * 12;
    const b = R.d; R.d += R.v * UNITS * dt;
    if (b < World.forkDist() && R.d >= World.forkDist()) World.commit(Math.random() - 0.5);
    Audio_.update({ running: false, speed: 0, gas: 0, slide: 0, offroad: 0, boost: 0, sun: 0.7, flow: 0.4, tunnel: 0 });
  }

  function smoke(dt) {
    if (state !== 'menu' && (R.drift || (R.dirt && R.v > 0.2)) && Math.random() < 0.8) {
      [-0.8, 0.8].forEach((x) => puffs.push({ x: x + (Math.random() - 0.5) * 0.2, y: 0.05, vx: (Math.random() - 0.5) * 1.2 - R.drift * 1.6, vy: 0.5 + Math.random() * 0.7, t: 0, life: 0.5 + Math.random() * 0.35, r: 0.16, dirt: R.dirt }));
    }
    puffs.forEach((p) => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.spark) p.vy -= 9 * dt; });
    puffs = puffs.filter((p) => p.t < p.life);
  }

  // First-run coaching: one short prompt at a time, each cleared by doing it
  function tips(dt, input) {
    if (UI.getSave().tutorialDone) return;
    const t = Controls.device === 'touch' || usesTouch(), p = Controls.device === 'pad';
    const list = [
      [t ? 'Slide your left thumb to steer' : p ? 'Steer with the left stick, right trigger is gas' : autoGas() ? 'Steer with ← →' : 'Hold ↑ for gas, steer with ← →', () => (R.steered += Math.abs(input.steer) * dt) > 1],
      ['Squeeze past traffic: near misses fill your boost', () => R.n.near > 0 || R.tipT > 16],
      [t ? 'Turn and tap DRIFT to slide through corners' : p ? 'Tap the left trigger while turning to drift' : 'Tap SPACE while turning to drift', () => R.n.drift > 0.5 || R.tipT > 16],
      [(t ? 'Hold BOOST' : p ? 'Hold X' : 'Hold SHIFT') + ' to boost: going fast is what lifts the sun', () => R.n.boost > 0.4 || R.tipT > 12],
      ['Pick a side at the fork to choose your route', () => R.n.stage > 0],
    ];
    if (R.tip >= list.length) { UI.tip(''); UI.getSave().tutorialDone = true; UI.persist(); return; }
    R.tipT += dt;
    UI.tip(list[R.tip][0]);
    if (list[R.tip][1]() && R.tipT > 1.2) { R.tip++; R.tipT = 0; }
  }

  function finish(quit) {
    const km = (R.d - START_D) / World.KM;
    const why = Object.entries(R.lost).sort((a, b) => b[1] - a[1])[0];
    const result = UI.recordRun({ km, score: Math.round(R.score), time: R.time, n: R.n, route: World.route.slice(), daily: mode === 'daily', trace: R.trace, sides: R.sides, won: R.won, oceanTime: R.oceanTime, why: why[1] > 0.12 ? why[0] : 'time' });
    if (quit) return;
    state = 'over'; UI.showHud(false); UI.showGameOver(result);
  }

  // ----- Rendering ---------------------------------------------------------------------------------
  const ghostSlot = {};
  function ghostActor(time) {
    const g = mode === 'daily' && state !== 'menu' && UI.dailyGhost();
    if (!g || !g.trace.length) return null;
    const f = time / 0.2, i = Math.floor(f) * 2;
    if (i + 3 >= g.trace.length) return null;
    const d = lerp(g.trace[i], g.trace[i + 2], f % 1), x = lerp(g.trace[i + 1], g.trace[i + 3], f % 1);
    const st = Math.floor(d / (World.STAGE * World.SEG));
    if (st > World.stage + 1) return null;
    for (let k = 0; k < Math.min(st, World.stage); k++) if (g.sides[k] !== R.sides[k]) return null; // it went another way
    return { d, x, branch: st > World.stage ? g.sides[st - 1] : 0, draw: (c, sx, sy, m, haze, yaw, view) => { c.globalAlpha = 0.38; CarArt.draw(c, CarArt.PLAYER_CARS[g.car] || CarArt.PLAYER_CARS.testarossa, g.car, sx, sy, m, { yaw, view, slot: ghostSlot, color: '#8ff4ff', dpr }); c.globalAlpha = 1; } };
  }

  let playerYaw = 0;
  function drawPlayer(c, sx, sy, m) {
    const save = UI.getSave();
    const spec = CarArt.PLAYER_CARS[R.car];
    const dark = clamp(1 - R.sun * 1.5 + World.inTunnel * 0.6 + World.weather.storm * 0.6 + R.night * 0.7, 0, 1);
    if (dark > 0.05 && state !== 'over') { // headlights
      c.save(); c.globalCompositeOperation = 'lighter'; c.translate(sx + playerYaw * m * 5, sy - m * 1.7); c.scale(1, 0.42);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, m * 2.7);
      g.addColorStop(0, `rgba(255,236,190,${0.3 * dark})`); g.addColorStop(1, 'rgba(255,236,190,0)');
      c.fillStyle = g; c.fillRect(-m * 2.7, -m * 2.7, m * 5.4, m * 5.4); c.restore();
    }
    const bounce = Math.sin(clock * 31) * R.v * 0.006 * m + (R.dirt ? (Math.random() - 0.5) * 0.07 * m : 0);
    if (R.safe > 0 && state === 'drive' && Math.floor(clock * 14) % 2) c.globalAlpha = 0.55;
    if (R.boosting) {
      c.save(); c.globalCompositeOperation = 'lighter';
      (spec.exhaust === 1 ? [-0.42] : [-0.45, 0.45]).forEach((x) => {
        const l = 0.45 + Math.random() * 0.25, fx = sx + x * m, fy = sy - 0.3 * m;
        const g = c.createRadialGradient(fx, fy, 0, fx, fy + l * 0.3 * m, l * m);
        g.addColorStop(0, 'rgba(190,240,255,0.95)'); g.addColorStop(0.25, 'rgba(70,170,255,0.7)'); g.addColorStop(0.6, 'rgba(255,60,190,0.3)'); g.addColorStop(1, 'rgba(255,60,190,0)');
        c.fillStyle = g; c.beginPath(); c.ellipse(fx, fy + l * 0.28 * m, 0.24 * m, l * m * 0.75, 0, 0, 7); c.fill();
      });
      c.restore();
    }
    CarArt.draw(c, spec, R.car, sx, sy + bounce, m, { yaw: playerYaw, roll: R.roll, slot: R.slot, brake: state === 'drive' && Controls.state.brake > 0.1, plate: save.plate, tread: R.v < 0.02 ? 0 : Math.floor(R.wheel) % 2, dpr });
    c.globalAlpha = 1;
    puffs.forEach((p) => {
      const k = p.t / p.life, r = (p.r + (p.spark ? 0 : k * 0.55)) * m;
      c.globalAlpha = (1 - k) * (p.spark ? 1 : 0.34);
      c.fillStyle = p.spark ? '#ffd27a' : p.dirt ? '#b98a78' : '#f3dcec';
      c.beginPath(); c.arc(sx + p.x * m, sy - p.y * m, r, 0, 7); c.fill();
    });
    c.globalAlpha = 1;
  }

  // Amber chevrons on the road, showing where an indicating car is about to go
  function laneArrow(c, sx, sy, m, t) {
    if (m < 2.5) return;
    const near = Math.min(1, (m - 2.5) / 2), sweep = (t.sigT * 1.7) % 1;
    sx += t.sig * m * 0.4; m = Math.max(m, 11); // big enough to notice while there's time to react
    c.lineJoin = 'miter'; c.lineWidth = Math.max(1.5, m * 0.13); c.strokeStyle = '#ffb52e';
    for (let i = 0; i < 3; i++) {
      const x = sx + t.sig * m * (1.0 + i * 0.6), w = m * 0.3 * t.sig, h = m * 0.2;
      c.globalAlpha = near * (0.35 + 0.65 * Math.max(0, 1 - Math.abs(sweep * 3 - i)));
      c.beginPath(); c.moveTo(x - w, sy - h * 1.6); c.lineTo(x, sy - h * 0.7); c.lineTo(x - w, sy + h * 0.3); c.stroke();
    }
    c.globalAlpha = 1;
  }

  function render(a) {
    const d = lerp(prev.d, R.d, a), x = lerp(prev.x, R.x, a), cx = lerp(prev.camX, camX, a);
    playerYaw = lerp(prev.yaw, R.yaw, a);
    const low = state === 'drive' && !R.arriveT ? clamp((0.24 - R.sun) / 0.24, 0, 1) : 0;
    const back = (1 - a) * DT * UNITS;
    const actors = [];
    if (state !== 'menu') traffic.forEach((t) => actors.push({
      d: t.d - t.v * back, x: lerp(t.px, t.x, a), branch: t.branch,
      draw: (c, sx, sy, m, haze, road, view) => {
        const lit = t.sig && Handling.blink(t.sigT), sky = World.weather, murk = Math.max(sky.fog, sky.dust);
        if (t.sig && t.moveT < Handling.MOVE * 0.6) laneArrow(c, sx, sy, m, t);
        c.globalAlpha = Math.max(0.12, 1 - haze * (0.75 + murk * 0.25));
        CarArt.draw(c, CarArt.TRAFFIC_CARS[t.type], t.type, sx, sy, m, { yaw: road + Handling.angle(t.side, t.v, PER_WIDTH), view, roll: t.roll, slot: t.slot, color: t.paint, brake: t.brake, signal: lit ? t.sig : 0, glow: Math.max(murk, sky.storm * 0.6, R.night * 0.5) * 0.85, dpr });
        c.globalAlpha = 1;
      },
    }));
    const ghost = ghostActor(R.time);
    if (ghost) actors.push(ghost);
    if (!UI.inGarage()) actors.push({ d, x, branch: 0, draw: drawPlayer });

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Whole pixels, or thin lines show between the strips of road
    if (shake > 0 && !calm) ctx.translate(Math.round((Math.random() - 0.5) * shake * 16 * dpr) / dpr, Math.round((Math.random() - 0.5) * shake * 10 * dpr) / dpr);
    const save = UI.getSave();
    const v = World.render(ctx, W, H, { dist: d, x, camX: cx, depth, sun: R.sun, flow: R.flow, sunStyle: R.night > 0.4 ? 'moon' : sunStyle(save.lifetimeKm), night: R.night, calm, speed01: Math.min(1, R.v), low, extras: quality.spec.extras }, actors);

    // Speed streaks at the edges
    const rush = clamp((R.v - 0.9) / 0.4, 0, 1) * (calm || !quality.spec.extras ? 0 : 1);
    if (rush > 0 && state === 'drive') {
      ctx.strokeStyle = `rgba(255,240,250,${0.26 * rush})`; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let i = 0; i < 26; i++) {
        const an = i * 2.399 + Math.floor(clock * 14 + i * 0.37) * 1.7, r0 = v.S * (0.72 + ((i * 0.618 + clock * 3) % 1) * 0.6), r1 = r0 + v.S * 0.22 * rush;
        ctx.moveTo(W / 2 + Math.cos(an) * r0, v.hy + Math.sin(an) * r0 * 0.75); ctx.lineTo(W / 2 + Math.cos(an) * r1, v.hy + Math.sin(an) * r1 * 0.75);
      }
      ctx.stroke();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Edge glow: a warning when the sun is low, a jolt when you hit something
    const warn = low * (0.35 + 0.2 * Math.sin(clock * 6));
    if (warn > 0.01 || flash > 0.01) {
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.56);
      g.addColorStop(0, 'rgba(255,40,110,0)'); g.addColorStop(1, `rgba(255,40,110,${Math.min(0.75, warn + flash)})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    if (state === 'drive' || state === 'ending') {
      UI.hud({ km: (R.d - START_D) / World.KM, score: R.score, kmh: R.v * KMH, combo: R.combo, comboT: R.comboT / 5, boost: R.boost, boosting: R.boosting, choice: World.forkDist() - R.d < 26000 && !World.choice.goal ? World.choice : null, x: R.x,
        goal: R.won ? 0 : (World.GOAL * World.STAGE * World.SEG - START_D) / World.KM, trend: R.trend, last: R.last, lastMax: R.lastMax, moon: R.won });
    }
  }

  // ----- Loop -----------------------------------------------------------------------------------------
  let last = 0, acc = 0, fpsAt = 0, broken = false;
  window.addEventListener('app-broken', () => { broken = true; Audio_.setVolumes(0, 0); });

  function showFps(now) {
    if (now - fpsAt < 1000) return;
    fpsAt = now;
    UI.fps(graphics().fps ? `${quality.fps || '…'} fps, ${level}, ${canvas.width} × ${canvas.height}` : '');
  }

  function frame(now) {
    if (broken) return;
    requestAnimationFrame(frame);
    if (graphics().cap && now - last < 10.5) return; // about 60 a second on faster screens
    Controls.pollPad();
    nav.refresh();
    showFps(now);
    if (quality.level !== level) resize();
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    UI.tick(now / 1000);
    if (state === 'pause') { Audio_.update({ running: false, speed: 0, gas: 0, slide: 0, offroad: 0, boost: 0, sun: R.sun, flow: 0, tunnel: 0 }); still(); return; }
    if (state === 'menu' && UI.covered()) { still(); return; } // a page covers the road: nothing needs to move
    quality.frame(dt, W * H);
    CarArt.warmStep(PAINTS);
    acc += dt;
    while (acc >= DT) { step(DT); acc -= DT; if (state === 'pause') { acc = 0; return; } }
    render(acc / DT);
    redraw = false;
  }
  function still() { quality.rest(); if (redraw) { redraw = false; render(1); } }

  // ----- Wiring ------------------------------------------------------------------------------------------
  UI.on('start', () => start('free'));
  UI.on('daily', () => start('daily'));
  UI.on('restart', () => start(mode));
  UI.on('pause', pause);
  UI.on('resume', resume);
  UI.on('menu', toMenu);
  UI.on('night', intoTheNight);
  UI.on('finish', () => { if (state === 'arrive') finish(false); });
  UI.on('volumes', () => { Audio_.init(); applyVolumes(); });
  UI.on('car', () => { if (state === 'menu') R.car = UI.getSave().settings.car; });
  UI.on('click', () => { Audio_.init(); Audio_.fx('click'); });
  UI.on('portrait', pause);
  UI.on('graphics', () => { resize(); quality.rest(); fpsAt = 0; });
  // One step back: Escape, Back on Android, the edge swipe on iPhones
  function goBack(action = Navigation.backAction(where())) {
    ({ close: UI.back, pause, resume, finish: () => finish(false), menu: toMenu }[action] || (() => {}))();
  }
  const where = () => ({ state, depth: UI.depth() });
  const nav = Navigation.create({ where, act: goBack });
  Controls.on('back', () => goBack());
  Controls.on('pause', () => { if (state === 'drive') pause(); else if (state === 'pause') goBack(); });
  Controls.on('restart', () => { if (['over', 'drive', 'pause', 'arrive'].includes(state)) { if (state !== 'over') finish(true); start(mode); } });
  Controls.on('mute', () => { UI.toggleMute(); applyVolumes(); });
  Controls.on('hidden', pause);
  ['menuMove', 'menuSide', 'confirm'].forEach((n) => Controls.on(n, (v) => UI[n](v)));

  UI.init(); Controls.initTouch();
  quality = Quality.create(graphics, UI.persist);
  UI.setLevel(() => quality.level);
  resize(); World.warm(); newRun((Math.random() * 1e9) >>> 0);
  // Browsers only allow sound after a tap or key press
  ['pointerdown', 'keydown'].forEach((e) => window.addEventListener(e, () => { Audio_.init(); applyVolumes(); }, { once: true }));
  ['pointerup', 'keydown', 'touchend'].forEach((e) => window.addEventListener(e, () => Audio_.resume(), { passive: true }));
  requestAnimationFrame(frame);

  // Test hook, only with ?debug in the address
  if (/[?&]debug\b/.test(location.search)) window.SC = { get R() { return R; }, get state() { return state; }, get traffic() { return traffic; }, start, step, render: () => render(1), pause, SUN, EARN, get quality() { return quality; } };
})();
