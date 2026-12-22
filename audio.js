/* =========================================================================
   SUNSET CHASE — audio.js
   Everything is synthesised live with WebAudio: a layered synthwave band and
   the car's own sounds. Music and effects have separate volume controls.

   Driving well adds layers; a sinking sun strips them away and muffles the
   mix. Pitch and tempo never bend, so the music always stays in key.
   ========================================================================= */

const Audio_ = (() => {
  const BPM = 104;
  const STEP = 60 / BPM / 4; // one sixteenth note
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // ----- Songs: chords are MIDI notes; lead is [step, note, length] per bar ------
  const Am = [57, 60, 64], F = [53, 57, 60], C = [55, 60, 64], G = [55, 59, 62], Em = [52, 55, 59], Dm = [53, 57, 62];
  const SONGS = {
    coast: {
      chords: [Am, F, C, G], roots: [33, 29, 36, 31],
      lead: [
        [[[0, 76, 6], [6, 74, 2], [8, 72, 6]], [[0, 69, 8], [10, 72, 4]], [[0, 76, 6], [6, 79, 4], [12, 76, 4]], [[0, 74, 12]]],
        [[[0, 72, 4], [4, 74, 4], [8, 76, 8]], [[0, 77, 6], [6, 76, 2], [8, 72, 6]], [[0, 79, 10]], [[0, 74, 6], [8, 71, 6]]],
      ],
    },
    night: {
      chords: [F, G, Am, Em], roots: [29, 31, 33, 28],
      lead: [
        [[[0, 72, 6], [8, 69, 6]], [[0, 74, 6], [8, 71, 4]], [[0, 76, 12]], [[0, 71, 8]]],
        [[[4, 69, 4], [8, 72, 6]], [[4, 71, 4], [8, 74, 6]], [[0, 72, 4], [4, 76, 10]], [[0, 74, 4], [6, 71, 8]]],
      ],
    },
    open: {
      chords: [C, G, Am, Dm], roots: [36, 31, 33, 38],
      lead: [
        [[[0, 76, 4], [4, 74, 4], [8, 72, 6]], [[0, 74, 10]], [[0, 72, 4], [4, 71, 4], [8, 69, 6]], [[0, 69, 4], [6, 72, 8]]],
        [[[0, 67, 6], [8, 72, 6]], [[0, 71, 8]], [[0, 76, 6], [6, 74, 2], [8, 72, 6]], [[0, 74, 12]]],
      ],
    },
  };
  const ZONE_SONG = { 'Palm Zone': 'coast', 'Coastal Zone': 'coast', 'Desert Zone': 'night', 'Nightfall Zone': 'night', 'Meadow Zone': 'open' };

  let ctx = null, timer = null;
  let master, musicVol, sfxVol, musicTone, duck, verb, echo, noise, gated;
  let engine = null;
  let step = 0, nextTime = 0;
  let song = SONGS.coast, nextSong = song;
  let volMusic = 0.7, volSfx = 0.8;
  // mode: 'menu' (pads and arp), 'drive' (full band), 'pause' (quiet and muffled)
  let mode = 'menu';
  const mood = { sun: 1, flow: 0, tunnel: 0 };

  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; };

  function noiseBuffer(sec, shape) {
    const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * shape(i / n); }
    return b;
  }

  // Builds the mixer: instruments -> tone filter -> volume -> compressor.
  function build(context) {
    ctx = context;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.18;
    comp.connect(ctx.destination);
    master = gain(0.8, comp);
    musicVol = gain(volMusic, master);
    sfxVol = gain(volSfx, master);
    musicTone = filter('lowpass', 9000, 0.3, musicVol);
    duck = gain(1, musicTone); // pads and bass dip under each kick
    verb = ctx.createConvolver();
    verb.buffer = noiseBuffer(2.4, (t) => Math.pow(1 - t, 3));
    const vf = filter('lowpass', 3800, 0.2, musicTone);
    verb.connect(gain(0.5, vf));
    gated = ctx.createConvolver(); // the 80s snare: big room, cut dead
    gated.buffer = noiseBuffer(0.24, (t) => (t < 0.85 ? 0.8 - t * 0.35 : (1 - t) * 3));
    gated.connect(gain(0.5, musicTone));
    echo = ctx.createDelay(1); echo.delayTime.value = STEP * 3;
    const fb = gain(0.36), ef = filter('lowpass', 2400, 0.2, fb);
    echo.connect(ef); fb.connect(echo); fb.connect(gain(0.8, musicTone)); fb.connect(gain(0.3, verb));
    noise = noiseBuffer(2, () => 1);
    nextTime = ctx.currentTime + 0.08;
  }

  function init() {
    if (ctx) { resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    build(new AC());
    buildEngine();
    timer = setInterval(() => schedule(ctx.currentTime + 0.14), 25);
    document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend(); else ctx.resume(); });
  }
  function resume() { if (ctx && ctx.state === 'suspended' && !document.hidden) ctx.resume(); }

  function schedule(until) {
    if (nextTime < ctx.currentTime - 0.3) nextTime = ctx.currentTime + 0.05; // after a suspend
    while (nextTime < until) { play(step, nextTime); nextTime += STEP; step++; }
  }

  // ----- Instruments ------------------------------------------------------------
  function env(t, peak, attack, dur, to) {
    const g = gain(0, to);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    return g;
  }
  function osc(type, f, t, dur, to, detune = 0) {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
    o.connect(to); o.start(t); o.stop(t + dur + 0.03); return o;
  }
  function hiss(t, dur, to) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.connect(to); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.02); return s;
  }
  function kick(t) {
    const o = osc('sine', 130, t, 0.32, env(t, 0.85, 0.003, 0.32, musicTone));
    o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
    duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(0.42, t); duck.gain.linearRampToValueAtTime(1, t + STEP * 3);
  }
  function snare(t) {
    const g = env(t, 0.34, 0.002, 0.16, musicTone);
    g.connect(gated);
    hiss(t, 0.16, filter('bandpass', 1900, 0.6, g));
    osc('triangle', 190, t, 0.12, env(t, 0.3, 0.002, 0.12, musicTone));
  }
  function hat(t, v, dur) { hiss(t, dur, filter('highpass', 7800, 0.4, env(t, v, 0.002, dur, musicTone))); }
  function bass(t, m, v) {
    const g = env(t, v, 0.006, STEP * 1.7, duck), f = filter('lowpass', 900, 4, g);
    f.frequency.setValueAtTime(260 + 900 * mood.sun, t); f.frequency.exponentialRampToValueAtTime(150, t + STEP * 1.5);
    osc('sawtooth', hz(m), t, STEP * 1.7, f, -5); osc('sawtooth', hz(m), t, STEP * 1.7, f, 6);
    osc('sine', hz(m), t, STEP * 1.7, env(t, v * 0.7, 0.006, STEP * 1.7, duck));
  }
  function pad(t, chord, dur) {
    const g = gain(0, duck), f = filter('lowpass', 500, 0.6, g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.5);
    g.gain.setValueAtTime(0.07, t + dur - 0.3); g.gain.linearRampToValueAtTime(0, t + dur + 0.5);
    f.frequency.setValueAtTime(420, t); f.frequency.linearRampToValueAtTime(700 + 900 * mood.sun, t + dur * 0.6); f.frequency.linearRampToValueAtTime(420, t + dur + 0.5);
    g.connect(verb);
    chord.forEach((m) => [-9, 0, 8].forEach((c) => osc('sawtooth', hz(m), t, dur + 0.5, f, c)));
  }
  function arp(t, m, v) {
    const g = env(t, v, 0.008, 0.28, duck); g.connect(echo);
    osc('triangle', hz(m), t, 0.28, filter('lowpass', 2600, 0.5, g));
  }
  // Soft, rounded lead: filtered saws with a late vibrato, never a raw square.
  function lead(t, m, dur) {
    const g = gain(0, musicTone), f = filter('lowpass', 1500, 0.8, g);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.11, t + 0.05);
    g.gain.setValueAtTime(0.11, t + dur * 0.7); g.gain.linearRampToValueAtTime(0, t + dur + 0.12);
    g.connect(echo); g.connect(verb);
    f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(1900, t + 0.12); f.frequency.linearRampToValueAtTime(1200, t + dur);
    const vib = ctx.createOscillator(), vg = gain(0); vib.frequency.value = 5; vib.connect(vg);
    vg.gain.setValueAtTime(0, t + 0.2); vg.gain.linearRampToValueAtTime(7, t + 0.55); vib.start(t); vib.stop(t + dur + 0.2);
    [-7, 7].forEach((c) => vg.connect(osc('sawtooth', hz(m), t, dur + 0.14, f, c).detune));
    osc('sine', hz(m - 12), t, dur + 0.14, gain(0.5, g));
  }

  // ----- Arrangement: which layers play right now ---------------------------------
  function play(n, t) {
    const s = n % 16, bar = Math.floor(n / 16), b4 = bar % 4;
    if (s === 0 && b4 === 0) song = nextSong;
    const chord = song.chords[b4], root = song.roots[b4];
    const driving = mode === 'drive', alive = mood.sun;
    if (s === 0) pad(t, chord, STEP * 16);
    if (driving) {
      if (s % 4 === 0) kick(t);
      if (s % 8 === 4 && alive > 0.12) snare(t);
      if (s % 4 === 2 && alive > 0.25) hat(t, 0.14, 0.09);
      else if (s % 2 === 0 && alive > 0.45) hat(t, 0.07, 0.035);
      if (s % 2 === 0) bass(t, root + (s % 8 === 6 ? 12 : 0), 0.19);
      else if (mood.flow > 0.5) bass(t, root + 12, 0.1);
    } else if (s === 0) bass(t, root, 0.14);
    if (driving ? (mood.flow > 0.15 && alive > 0.3) : true) {
      if (s % 2 === 0) { const k = [0, 1, 2, 1, 0, 2, 1, 2][s / 2]; arp(t, chord[k] + 12, driving ? 0.05 + mood.flow * 0.04 : 0.05); }
    }
    // Lead plays 4 bars, rests 4 bars; drops out when the sun is low
    const phrase = Math.floor(bar / 4) % 4;
    if (driving && phrase % 2 === 1 && alive > 0.3) song.lead[(phrase - 1) / 2][b4].forEach(([at, m, len]) => { if (at === s) lead(t, m, len * STEP); });
  }

  // ----- Car sounds -----------------------------------------------------------------
  function loop(to) { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(to); s.start(); return s; }
  function buildEngine() {
    const out = gain(0, sfxVol), tone = filter('lowpass', 400, 1.2, out);
    const mk = (type, v) => { const o = ctx.createOscillator(); o.type = type; o.connect(gain(v, tone)); o.start(); return o; };
    const o = [mk('sawtooth', 0.4), mk('sawtooth', 0.28), mk('triangle', 0.6)];
    const wind = gain(0, sfxVol), windF = filter('bandpass', 700, 0.5, wind); loop(windF);
    const skid = gain(0, sfxVol), skidF = filter('bandpass', 1150, 7, skid); loop(skidF);
    const dirt = gain(0, sfxVol); loop(filter('lowpass', 240, 1, dirt));
    const rain = gain(0, sfxVol); loop(filter('highpass', 2600, 0.2, filter('lowpass', 7500, 0.2, rain)));
    const gale = gain(0, sfxVol), galeF = filter('bandpass', 420, 1.6, gale); loop(galeF);
    engine = { out, tone, o, wind, windF, skid, skidF, dirt, rain, gale, galeF };
  }
  const to = (p, v, tc = 0.06) => p.setTargetAtTime(v, ctx.currentTime, tc);

  // s: { running, speed 0..1.4, gas, slide 0..1, offroad, boost, sun, flow, tunnel, rain, wind }
  function update(s) {
    if (!ctx || !engine) return;
    mood.sun = s.sun; mood.flow = s.flow; mood.tunnel = s.tunnel;
    const on = s.running ? 1 : 0;
    const gears = 5, g = Math.min(gears - 1, Math.floor(s.speed * gears * 0.98)), inGear = s.speed * gears - g;
    const rpm = 0.42 + Math.min(1.25, inGear) * 0.42 + g * 0.05;
    const f = 46 + rpm * 78;
    to(engine.o[0].frequency, f); to(engine.o[1].frequency, f * 1.505); to(engine.o[2].frequency, f * 0.5);
    to(engine.tone.frequency, 240 + rpm * 460 + s.gas * 320 + s.boost * 700);
    to(engine.out.gain, on * (0.075 + s.gas * 0.05 + s.boost * 0.05), 0.1);
    to(engine.wind.gain, on * s.speed * s.speed * 0.05); to(engine.windF.frequency, 450 + s.speed * 900);
    to(engine.skid.gain, on * s.slide * 0.16, 0.05); to(engine.skidF.frequency, 1000 + s.slide * 350);
    to(engine.dirt.gain, on * s.offroad * Math.min(1, s.speed * 2) * 0.7);
    to(engine.rain.gain, on * (s.rain || 0) * 0.075, 0.5);
    to(engine.gale.gain, on * (s.wind || 0) * 0.3, 0.5); to(engine.galeF.frequency, 380 + 160 * Math.sin(ctx.currentTime * 0.8) + 70 * Math.sin(ctx.currentTime * 2.1), 0.2);
    // A sinking sun closes the filter; a tunnel does the same, more gently.
    const open = mode === 'pause' ? 500 : (700 + 9500 * Math.min(1, s.sun * 1.8)) * (1 - s.tunnel * 0.55);
    to(musicTone.frequency, open, 0.35);
    to(musicVol.gain, volMusic * (mode === 'pause' ? 0.35 : 1), 0.2);
  }

  const now = () => ctx.currentTime;
  const notes = (list, gap, type, v, dur) => list.forEach((m, i) => { const g = env(now() + i * gap, v, 0.006, dur, sfxVol); g.connect(gain(0.5, verb)); osc(type, hz(m), now() + i * gap, dur, g); });
  const FX = {
    click: () => notes([84], 0, 'triangle', 0.12, 0.07),
    near: (pan) => { // a car rushing past the window
      const t = now(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1);
      if (p.pan) { p.pan.setValueAtTime(pan * 0.3, t); p.pan.linearRampToValueAtTime(pan, t + 0.3); }
      p.connect(sfxVol);
      const f = filter('bandpass', 1500, 0.9, env(t, 0.4, 0.07, 0.42, p));
      f.frequency.setValueAtTime(1700, t); f.frequency.exponentialRampToValueAtTime(380, t + 0.4);
      hiss(t, 0.42, f);
    },
    combo: (n) => notes([69, 72, 76, 79, 81, 84, 88, 91].slice(Math.min(6, n - 1), Math.min(6, n - 1) + 2), 0.06, 'triangle', 0.13, 0.22),
    good: () => notes([76, 81], 0.08, 'triangle', 0.13, 0.3),
    checkpoint: () => notes([69, 72, 76, 81, 84], 0.085, 'triangle', 0.17, 0.6),
    mission: () => notes([72, 76, 79, 84], 0.1, 'sine', 0.2, 0.55),
    crash: () => {
      const t = now();
      hiss(t, 0.5, filter('lowpass', 900, 0.8, env(t, 0.9, 0.003, 0.5, sfxVol)));
      const o = osc('sine', 110, t, 0.35, env(t, 0.7, 0.003, 0.35, sfxVol)); o.frequency.exponentialRampToValueAtTime(36, t + 0.3);
    },
    boost: () => {
      const t = now(), f = filter('bandpass', 400, 1.2, env(t, 0.35, 0.12, 0.8, sfxVol));
      f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.5); hiss(t, 0.8, f);
    },
    // Thunder: a sharp crack when close, then a long low roll
    thunder: (e) => {
      const t = now() + e.delay, p = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1);
      if (p.pan) p.pan.value = e.pan;
      p.connect(sfxVol);
      if (e.power > 0.7) hiss(t, 0.18, filter('bandpass', 1300, 0.5, env(t, 0.4 * e.power, 0.002, 0.18, p)));
      const f = filter('lowpass', 240, 0.6, env(t, 1.3 * e.power, 0.07, 2.6, p));
      f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(70, t + 2.4);
      const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(f); s.start(t, Math.random()); s.stop(t + 2.7);
    },
    last: () => notes([69, 65, 69], 0.13, 'triangle', 0.2, 0.4),
    tick: () => notes([76], 0, 'triangle', 0.13, 0.12),
    over: () => notes([76, 72, 69, 64, 57], 0.2, 'sine', 0.2, 1),
  };
  function fx(name, arg) { if (ctx && ctx.state === 'running') FX[name](arg); }

  function setMode(m) { mode = m; if (m === 'drive') step -= step % 16; }
  function setZone(z) { nextSong = SONGS[ZONE_SONG[z]] || SONGS.coast; }
  function setVolumes(m, s) { volMusic = m; volSfx = s; if (ctx) { to(musicVol.gain, m, 0.05); to(sfxVol.gain, s, 0.05); } }

  return { init, resume, update, fx, setMode, setZone, setVolumes };
})();
