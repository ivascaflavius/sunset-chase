/* =========================================================================
   SUNSET CHASE — ui.js
   Menus, garage, results and the in-game display, plus everything that is
   saved between visits (localStorage): records, missions, cars, the daily.
   ========================================================================= */

const UI = (() => {
  const KEY = 'sunsetchase_save_v1';
  const $ = (id) => document.getElementById(id);
  const CARS = Object.keys(CarArt.PLAYER_CARS).sort((a, b) => CarArt.PLAYER_CARS[a].stars - CarArt.PLAYER_CARS[b].stars);
  const PLATE_COLORS = ['#ffffff', '#ffe27a', '#ff8c42', '#2de2e6', '#b9a2ff', '#111111'];
  const PLATE_ICONS = ['🌴', '🌵', '☀️', '🏙️'];
  const FILTERS = [['none', 'None'], ['bloom', 'Neon'], ['midnight', 'Midnight'], ['scanlines', 'VHS'], ['pastel', 'Pastel'], ['purple', 'Purple']];

  // Missions grow harder each time you finish one of that kind.
  const MISSIONS = {
    near: { text: (n) => `Get ${n} near misses in one run`, goal: (l) => 6 + l * 5 },
    pass: { text: (n) => `Overtake ${n} cars in one run`, goal: (l) => 30 + l * 25 },
    corner: { text: (n) => `Take ${n} clean corners in one run`, goal: (l) => 4 + l * 3 },
    drift: { text: (n) => `Drift for ${n} seconds in one run`, goal: (l) => 5 + l * 5 },
    combo: { text: (n) => `Reach a ×${n} combo`, goal: (l) => Math.min(8, 4 + l) },
    boost: { text: (n) => `Boost for ${n} seconds in one run`, goal: (l) => 6 + l * 5 },
    stage: { text: (n) => `Pass ${n} checkpoint${n > 1 ? 's' : ''} in one run`, goal: (l) => 2 + l },
    clean: { text: (n) => `Drive ${n} km without a crash`, goal: (l) => 2 + l },
    score: { text: (n) => `Score ${n.toLocaleString('en')} in one run`, goal: (l) => 15000 + l * 15000 },
  };
  const ACHIEVEMENTS = [
    ['first_sunset', 'First drive', (s) => s.runs > 0 || s.lifetimeKm > 0],
    ['ten_km', '10 km driven', (s) => s.lifetimeKm >= 10],
    ['hundred_km', '100 km driven', (s) => s.lifetimeKm >= 100],
    ['flow_master', 'Reached a ×8 combo', (s) => s.bestCombo >= 8],
    ['nightfall', 'Saw the neon city', (s) => s.zonesEverVisited.includes('Nightfall Zone')],
    ['ocean', 'Reached the ocean', (s) => s.oceans > 0],
    ['all_zones', 'Visited every zone', (s) => World.ZONES.every((z) => s.zonesEverVisited.includes(z))],
    ['collector', 'Unlocked every car', (s) => CARS.every((c) => owned(c, s))],
  ];

  let save = null;
  const handlers = {};
  const on = (n, f) => { handlers[n] = f; };
  const fire = (n, a) => handlers[n] && handlers[n](a);
  const isTouch = () => navigator.maxTouchPoints > 0 && window.matchMedia('(pointer: coarse)').matches;

  // ----- Saved data ------------------------------------------------------------------
  function defaults() {
    return {
      plate: { text: 'SUNSET1', color: PLATE_COLORS[0], icon: PLATE_ICONS[0] },
      settings: { music: 0.7, sfx: 0.8, muted: false, filter: 'none', car: 'testarossa', autoGas: isTouch(), graphics: { ...Quality.DEFAULTS } },
      bestDistanceKm: 0, bestScore: 0, bestCombo: 1, lifetimeKm: 0, runs: 0, zonesEverVisited: [], achievements: [],
      oceans: 0, bestOceanTime: 0, stars: 0, levels: {}, missions: [], cars: ['testarossa'], tutorialDone: false, daily: null,
    };
  }
  function load() {
    const d = defaults();
    let old = null;
    try { old = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* unreadable save: start fresh */ }
    save = Object.assign({}, d, old);
    save.settings = Object.assign({}, d.settings, old && old.settings);
    save.settings.graphics = { ...Quality.DEFAULTS, ...save.settings.graphics };
    save.plate = Object.assign({}, d.plate, old && old.plate);
    if (old && old.settings && old.settings.soundOn === false) { save.settings.muted = true; delete save.settings.soundOn; }
    if (!CarArt.PLAYER_CARS[save.settings.car]) save.settings.car = 'testarossa';
    if (!save.cars.includes(save.settings.car)) save.cars.push(save.settings.car); // keep a car chosen before unlocks existed
    fillMissions();
  }
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* storage full or blocked */ } }
  const owned = (c, s = save) => s.cars.includes(c) || s.stars >= CarArt.PLAYER_CARS[c].stars;

  function fillMissions() {
    save.missions = save.missions.filter((m) => MISSIONS[m.kind] && !m.done);
    const kinds = Object.keys(MISSIONS);
    // Gentle, teachable ones first; random after that
    const starter = ['near', 'stage', 'corner'];
    while (save.missions.length < 3) {
      const free = kinds.filter((k) => !save.missions.some((m) => m.kind === k));
      const kind = save.stars === 0 ? starter.find((k) => free.includes(k)) || free[0] : free[Math.floor(Math.random() * free.length)];
      save.missions.push({ kind, goal: MISSIONS[kind].goal(save.levels[kind] || 0), best: 0, done: false });
    }
  }
  const missionText = (m) => MISSIONS[m.kind].text(m.goal);
  function checkMissions(n, onDone) {
    save.missions.forEach((m) => {
      if (m.done) return;
      m.now = n[m.kind];
      if (m.now >= m.goal) { m.done = true; save.stars++; save.levels[m.kind] = (save.levels[m.kind] || 0) + 1; persist(); onDone(missionText(m)); }
    });
  }

  // ----- Daily road --------------------------------------------------------------------
  const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
  const dailySeed = () => Util.hash(today(), 777);
  const dailyLabel = () => new Date().toLocaleDateString('en', { day: 'numeric', month: 'long' });
  const dailyGhost = () => (save.daily && save.daily.date === today() ? save.daily : null);

  function recordRun(r) {
    const before = { km: save.bestDistanceKm, score: save.bestScore };
    const hadCars = CARS.filter((c) => save.cars.includes(c));
    save.runs++; save.lifetimeKm += r.km;
    if (r.won) { save.oceans++; save.bestOceanTime = save.bestOceanTime ? Math.min(save.bestOceanTime, r.oceanTime) : r.oceanTime; }
    save.bestDistanceKm = Math.max(save.bestDistanceKm, r.km);
    save.bestScore = Math.max(save.bestScore, r.score);
    save.bestCombo = Math.max(save.bestCombo, r.n.combo);
    r.route.forEach((z) => { if (!save.zonesEverVisited.includes(z)) save.zonesEverVisited.push(z); });
    CARS.forEach((c) => { if (owned(c) && !save.cars.includes(c)) save.cars.push(c); });
    let dailyBest = null;
    if (r.daily) {
      const g = dailyGhost();
      dailyBest = g ? g.km : 0;
      if (!g || r.km > g.km) save.daily = { date: today(), km: r.km, score: r.score, trace: r.trace.slice(0, 9000), sides: r.sides, car: save.settings.car };
    }
    ACHIEVEMENTS.forEach(([id, , test]) => { if (!save.achievements.includes(id) && test(save)) save.achievements.push(id); });
    const missions = save.missions.map((m) => ({ text: missionText(m), done: m.done, now: Math.min(m.now || 0, m.goal), goal: m.goal }));
    const unlocked = CARS.filter((c) => save.cars.includes(c) && !hadCars.includes(c));
    save.missions.forEach((m) => { m.now = 0; });
    fillMissions(); persist();
    return { ...r, before, missions, unlocked, dailyBest };
  }

  // ----- Screens ------------------------------------------------------------------------------
  let current = 'menu', trail = [];
  function showScreen(name, keepTrail) {
    if (!keepTrail) trail = [];
    current = name;
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
    if (name === 'menu') { renderMenu(); if (!document.hidden) Updates.look(); }
    if (name === 'garage') renderGarage();
    if (name === 'journey') renderJourney();
    if (name === 'settings') renderSettings();
    if (name === 'about') $('about-version').textContent = 'Version ' + APP_VERSION;
    orientation();
    if (!name) { if (document.activeElement) document.activeElement.blur(); return; }
    // Wait a moment on the results, so a held key doesn't press the button
    const focus = () => { if (current === name) { const b = document.querySelector(`#screen-${name} [data-focus]`); if (b) b.focus({ preventScroll: true }); } };
    if (name === 'gameover') setTimeout(focus, 700); else focus();
  }
  const depth = () => trail.length;
  const covered = () => ['journey', 'settings', 'help', 'about'].includes(current); // nothing moves behind these
  function open(name) { trail.push(current); showScreen(name, true); }
  // Returns true if there was a previous screen to go back to.
  function back() { if (!trail.length) return false; const to = trail.pop(); persist(); showScreen(to, true); return true; }

  const ACTIONS = {
    start: () => fire('start'), daily: () => fire('daily'), restart: () => fire('restart'), pause: () => fire('pause'), resume: () => fire('resume'), menu: () => fire('menu'),
    night: () => fire('night'), finish: () => fire('finish'),
    garage: () => open('garage'), journey: () => open('journey'), settings: () => open('settings'), help: () => open('help'), about: () => open('about'), back,
    install, update,
    prevCar: () => menuSide(-1), nextCar: () => menuSide(1), fullscreen,
  };
  function fullscreen() {
    const d = document;
    if (d.fullscreenElement) d.exitFullscreen();
    else if (d.documentElement.requestFullscreen) d.documentElement.requestFullscreen().then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {});
  }

  function focusables() { return [...document.querySelectorAll('.screen.active button, .screen.active input, .screen.active [tabindex]')].filter((e) => !e.disabled && e.offsetParent); }
  function menuMove(d) {
    const l = focusables(); if (!l.length) return;
    const i = l.indexOf(document.activeElement);
    l[i < 0 ? 0 : (i + d + l.length) % l.length].focus();
  }
  function confirm() { const e = document.activeElement; if (e && e.click && e !== document.body) e.click(); }
  function menuSide(d) {
    if (current !== 'garage' || (document.activeElement && document.activeElement.type === 'text')) return;
    shown = (shown + d + CARS.length) % CARS.length; pickCar(); renderGarage();
  }

  function renderMenu() {
    $('menu-best').textContent = save.bestScore ? `Best ${save.bestScore.toLocaleString('en')}  ·  ${save.bestDistanceKm.toFixed(1)} km` : save.bestDistanceKm ? `Best ${save.bestDistanceKm.toFixed(1)} km` : 'Your first drive awaits';
    const g = dailyGhost();
    $('daily-sub').textContent = g ? `${dailyLabel()} · your best ${g.km.toFixed(1)} km` : `${dailyLabel()} · not driven yet`;
    renderMissions($('menu-missions'));
  }
  function renderMissions(el, list) {
    el.innerHTML = '';
    (list || save.missions.map((m) => ({ text: missionText(m), done: m.done, now: Math.min(m.now || 0, m.goal), goal: m.goal }))).forEach((m) => {
      const li = document.createElement('li');
      li.className = m.done ? 'done' : '';
      const t = document.createElement('span'); t.textContent = m.text;
      const p = document.createElement('em');
      p.textContent = m.done ? 'Done ★' : m.now ? `${m.now < 10 && m.now % 1 ? m.now.toFixed(1) : Math.floor(m.now).toLocaleString('en')} / ${m.goal.toLocaleString('en')}` : '';
      li.append(t, p); el.append(li);
    });
  }

  // ----- Garage ---------------------------------------------------------------------------------
  let shown = 0;
  function pickCar() { const c = CARS[shown]; if (owned(c)) { save.settings.car = c; persist(); fire('car'); } }
  function renderGarage() {
    const id = CARS[shown], car = CarArt.PLAYER_CARS[id], have = owned(id);
    $('car-name').textContent = car.label;
    $('car-blurb').textContent = have ? car.blurb : `Complete ${car.stars} missions to unlock (${save.stars} so far)`;
    $('screen-garage').classList.toggle('locked', !have);
    const rows = [['Top speed', car.stats.top, 0.85, 1.1], ['Acceleration', car.stats.accel, 0.85, 1.1], ['Grip', car.stats.grip, 0.75, 1.22], ['Boost', car.stats.boost, 0.6, 1.4]];
    $('car-stats').innerHTML = rows.map(([n, v, a, b]) => `<li><span>${n}</span><i><b style="width:${Math.round(((v - a) / (b - a)) * 100)}%"></b></i></li>`).join('');
    $('plate-input').value = save.plate.text;
    swatches($('plate-colors'), PLATE_COLORS, 'color', (b, c) => { b.style.background = c; b.setAttribute('aria-label', 'Plate colour ' + c); });
    swatches($('plate-icons'), PLATE_ICONS, 'icon', (b, c) => { b.textContent = c; });
  }
  function swatches(el, list, key, dress) {
    el.innerHTML = '';
    list.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'swatch' + (save.plate[key] === c ? ' selected' : '');
      dress(b, c);
      b.addEventListener('click', () => { save.plate[key] = c; persist(); fire('click'); [...el.children].forEach((o) => o.classList.toggle('selected', o === b)); });
      el.append(b);
    });
  }
  function tick(t) { // the turning car in the garage: the same model you drive
    if (current !== 'garage') return;
    const c = $('car-canvas'), r = c.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(r.width * d)) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); }
    const x = c.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, r.width, r.height);
    const id = CARS[shown], m = Math.min(r.width / 3.7, r.height / 1.95);
    x.globalAlpha = owned(id) ? 1 : 0.45;
    CarArt.draw(x, CarArt.PLAYER_CARS[id], id, r.width / 2, r.height * 0.86, m, { yaw: Math.sin(t * 0.7) * 0.33, plate: save.plate, dpr: d });
    x.globalAlpha = 1;
  }

  // ----- Journey and settings ------------------------------------------------------------------------
  function renderJourney() {
    const rows = [['Best score', save.bestScore.toLocaleString('en')], ['Longest drive', save.bestDistanceKm.toFixed(1) + ' km'], ['Best combo', '×' + save.bestCombo], ['Ocean reached', save.oceans ? `${save.oceans}×, fastest ${clock(save.bestOceanTime)}` : 'Not yet'], ['Total driven', save.lifetimeKm.toFixed(1) + ' km'], ['Zones visited', `${save.zonesEverVisited.length} of ${World.ZONES.length}`], ['Missions completed', save.stars]];
    $('journey-stats').innerHTML = rows.map(([a, b]) => `<li><span>${a}</span><strong>${b}</strong></li>`).join('');
    $('journey-awards').innerHTML = ACHIEVEMENTS.map(([id, label]) => `<li class="${save.achievements.includes(id) ? 'done' : ''}">${label}</li>`).join('');
  }
  function renderSettings() {
    const s = save.settings;
    $('set-music').value = s.muted ? 0 : s.music * 100; $('set-sfx').value = s.muted ? 0 : s.sfx * 100;
    $('set-autogas').checked = s.autoGas;
    const row = $('filter-row'); row.innerHTML = '';
    FILTERS.forEach(([id, label]) => {
      const b = document.createElement('button');
      b.textContent = label; b.className = 'chip' + (s.filter === id ? ' selected' : ''); b.setAttribute('aria-pressed', s.filter === id);
      b.addEventListener('click', () => { s.filter = id; persist(); applyFilter(); fire('click'); [...row.children].forEach((o) => { o.classList.toggle('selected', o === b); o.setAttribute('aria-pressed', o === b); }); });
      row.append(b);
    });
    renderGraphics();
  }
  // ----- Graphics -----------------------------------------------------------------
  const LEVEL_NAMES = [['auto', 'Auto'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']];
  const LEVEL_NOTES = { high: 'Sharpest picture and every effect.', medium: 'A slightly softer picture, easier on the battery.', low: 'For slower devices: softer, without extra light effects.' };
  let level = () => 'high'; // what's in use now; game.js knows
  function renderGraphics() {
    const g = save.settings.graphics, row = $('quality-row'); row.innerHTML = '';
    LEVEL_NAMES.forEach(([id, label]) => {
      const b = document.createElement('button');
      b.textContent = label; b.className = 'chip' + (g.mode === id ? ' selected' : ''); b.setAttribute('aria-pressed', g.mode === id);
      b.addEventListener('click', () => { g.mode = id; persist(); fire('graphics'); fire('click'); renderGraphics(); row.children[LEVEL_NAMES.findIndex((l) => l[0] === id)].focus(); });
      row.append(b);
    });
    const now = level();
    $('quality-note').textContent = g.mode === 'auto' ? `Picks what runs smoothly. Now using ${now[0].toUpperCase() + now.slice(1)}.` : LEVEL_NOTES[g.mode];
    $('set-cap').checked = g.cap; $('set-fps').checked = g.fps;
  }
  function fps(text) { set('fps', text); }

  // ----- Installing and updating ------------------------------------------------------
  function refreshApp() {
    document.querySelectorAll('[data-action="install"]').forEach((b) => { b.hidden = !Updates.canInstall(); });
    document.querySelectorAll('[data-action="update"]').forEach((b) => { b.hidden = !Updates.ready(); });
  }
  async function install() { if (await Updates.install() === 'by hand') toast('Add to your Home Screen', 'Open the Share menu, then Add to Home Screen'); }
  async function update() { if (!await Updates.apply()) toast('Another tab is open', 'Close the other Sunset Chase tab, then update'); }

  function applyFilter() { $('stage').className = save.settings.filter === 'none' ? '' : 'filter-' + save.settings.filter; }
  function toggleMute() { save.settings.muted = !save.settings.muted; persist(); toast(save.settings.muted ? 'Sound off' : 'Sound on', ''); if (current === 'settings') renderSettings(); }

  function showPause() { renderMissions($('pause-missions')); showScreen('pause'); }

  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  function showArrive(r) {
    const best = save.bestOceanTime;
    $('arrive-text').textContent = `You outran the sunset in ${clock(r.time)} with ${r.score.toLocaleString('en')} points.` + (best ? (r.time < best ? ' Your fastest yet.' : ` Your fastest is ${clock(best)}.`) : '');
    showScreen('arrive');
  }

  function showGameOver(r) {
    const isBest = r.score > r.before.score;
    $('over-reason').textContent = r.won ? 'You reached the ocean before dark.' : {
      time: 'You ran out of daylight. Fill your boost with near misses and drifts, then use it to lift the sun.',
      crash: r.n.crashes === 1 ? 'One crash cost you the most sunlight.' : `${r.n.crashes} crashes cost you the most sunlight.`, dirt: 'Leaving the road cost you the most sunlight.', slow: 'Slow driving cost you the most sunlight.',
    }[r.why];
    $('over-score').textContent = r.score.toLocaleString('en');
    const gap = r.before.score - r.score;
    $('over-best').textContent = isBest ? (r.before.score ? `New best! ${(r.score - r.before.score).toLocaleString('en')} more than before` : 'Your first score to beat') : `${gap.toLocaleString('en')} short of your best`;
    $('over-best').classList.toggle('win', isBest);
    const cells = [[r.km.toFixed(2) + ' km', 'Distance'], [clock(r.time), 'Time'], [r.n.near, 'Near misses'], ['×' + r.n.combo, 'Best combo']];
    $('over-stats').innerHTML = cells.map(([a, b]) => `<li><strong>${a}</strong><span>${b}</span></li>`).join('');
    const notes = [];
    if (r.daily) notes.push(r.km > r.dailyBest ? (r.dailyBest ? 'New daily best. Your ghost has been updated.' : 'Your ghost is saved. Race it by driving again.') : `Daily best is still ${r.dailyBest.toFixed(1)} km`);
    r.unlocked.forEach((c) => notes.push(`${CarArt.PLAYER_CARS[c].label} unlocked in the garage`));
    $('over-note').textContent = notes.join(' · ');
    renderMissions($('over-missions'), r.missions);
    showScreen('gameover');
  }

  // ----- In-game display ---------------------------------------------------------------------------------
  const cache = {};
  function set(id, v) { if (cache[id] !== v) { cache[id] = v; $(id).textContent = v; } }
  function showHud(show, touch) {
    $('hud').hidden = !show; $('touch-controls').hidden = !show || !touch;
    document.body.classList.toggle('touch', !!touch);
    if (!show) { $('fork').classList.remove('on'); $('last').classList.remove('on'); tip(''); $('popups').innerHTML = ''; }
  }
  function hud(h) {
    set('hud-score', Math.round(h.score).toLocaleString('en'));
    set('hud-km', h.goal ? `${h.km.toFixed(1)} of ${Math.round(h.goal)} km` : h.km.toFixed(1) + ' km');
    const trend = h.trend > 0.004 ? 'rising' : h.trend < -0.04 ? 'dropping' : '';
    if (cache.trend !== trend) { cache.trend = trend; $('hud').dataset.sun = trend; }
    $('last').classList.toggle('on', h.last > 0);
    if (h.last > 0) { set('last-num', String(Math.ceil(h.last))); set('last-text', h.moon ? 'Boost to catch the moon' : 'Boost to catch the sun'); $('last-bar').style.transform = `scaleX(${(h.last / h.lastMax).toFixed(3)})`; }
    set('hud-speed', String(Math.round(h.kmh)));
    set('hud-combo', '×' + h.combo);
    $('hud-combo-wrap').classList.toggle('on', h.combo > 1);
    $('hud-combo-bar').style.transform = `scaleX(${Math.max(0, h.comboT).toFixed(3)})`;
    ['hud-boost', 'touch-boost-fill'].forEach((id) => { $(id).style.transform = `scaleX(${h.boost.toFixed(3)})`; });
    $('hud').classList.toggle('boosting', h.boosting);
    $('fork').classList.toggle('on', !!h.choice);
    if (h.choice) {
      set('fork-left', World.shortName(h.choice.left)); set('fork-right', World.shortName(h.choice.right));
      $('fork').dataset.side = h.x < 0 ? 'left' : 'right';
    }
  }
  function popup(a, b, bad) {
    const box = $('popups');
    while (box.children.length > 1) box.firstChild.remove();
    const el = document.createElement('div');
    el.className = 'popup' + (bad ? ' bad' : '');
    const s = document.createElement('small'); s.textContent = b;
    el.append(a, s); box.append(el);
    setTimeout(() => el.remove(), 1100);
  }
  let bannerT, toastT;
  function zoneBanner(a, b) { $('banner-title').textContent = a; $('banner-sub').textContent = b; const e = $('banner'); e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => e.classList.remove('on'), 2600); }
  function toast(a, b) { $('toast-title').textContent = a; $('toast-text').textContent = b; const e = $('toast'); e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 2800); }
  function tip(t) { if (cache.tip === t) return; cache.tip = t; $('tip').textContent = t; $('tip').classList.toggle('on', !!t); }

  // ----- Start-up --------------------------------------------------------------------------------------------
  function orientation() {
    // Menus work both ways up. Only the road needs a wide screen.
    const p = isTouch() && window.innerHeight > window.innerWidth;
    if (p && !current) fire('portrait'); // pauses, which brings up the pause screen
    $('portrait').hidden = !(p && (!current || current === 'pause'));
  }
  function init() {
    load(); applyFilter();
    shown = Math.max(0, CARS.indexOf(save.settings.car));
    document.querySelectorAll('[data-action]').forEach((b) => b.addEventListener('click', () => { fire('click'); ACTIONS[b.dataset.action](); }));
    ['music', 'sfx'].forEach((k) => {
      $('set-' + k).addEventListener('input', (e) => {
        if (save.settings.muted) { save.settings.muted = false; save.settings[k === 'music' ? 'sfx' : 'music'] = 0; }
        save.settings[k] = e.target.value / 100; persist(); fire('volumes');
      });
      $('set-' + k).addEventListener('change', () => fire('click'));
    });
    $('set-autogas').addEventListener('change', (e) => { save.settings.autoGas = e.target.checked; persist(); fire('click'); });
    [['cap', 'set-cap'], ['fps', 'set-fps']].forEach(([k, id]) => $(id).addEventListener('change', (e) => { save.settings.graphics[k] = e.target.checked; persist(); fire('graphics'); fire('click'); }));
    $('plate-input').addEventListener('input', (e) => { save.plate.text = e.target.value.toUpperCase().slice(0, 7); persist(); });
    $('plate-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); });
    if (!document.documentElement.requestFullscreen) document.querySelectorAll('[data-action="fullscreen"]').forEach((b) => { b.hidden = true; });
    window.addEventListener('resize', orientation);
    Updates.start(refreshApp); refreshApp();
    showScreen('menu');
  }

  return { init, on, back, depth, covered, fps, setLevel(f) { level = f; }, showScreen, showPause, showGameOver, showArrive, showHud, hud, popup, zoneBanner, toast, tip, tick, recordRun, checkMissions, persist, inGarage: () => current === 'garage', isTouch, toggleMute, menuMove, menuSide, confirm, dailySeed, dailyLabel, dailyGhost, getSave: () => save };
})();
