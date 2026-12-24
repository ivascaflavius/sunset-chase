/* =========================================================================
   SUNSET CHASE — controls.js
   Keyboard, gamepad and touch, merged into one state the game reads:
     steer -1..1, gas 0..1, brake 0..1, boost true/false
   One-off presses (pause, restart, confirm) arrive through on(name, fn).
   ========================================================================= */

const Controls = (() => {
  const state = { steer: 0, gas: 0, brake: 0, boost: false };
  const handlers = {};
  const on = (name, fn) => { handlers[name] = fn; };
  const fire = (name, arg) => handlers[name] && handlers[name](arg);
  let lastDevice = 'keys'; // what the player last used; decides the hint wording

  // ----- Keyboard ---------------------------------------------------------------
  const keys = new Set();
  const has = (...codes) => codes.some((c) => keys.has(c));
  const DRIVE_KEYS = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  let driving = false; // while driving, keys must not scroll or press buttons

  window.addEventListener('keydown', (e) => {
    if (e.target && e.target.tagName === 'INPUT' && e.target.type === 'text') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    lastDevice = 'keys';
    if (driving && DRIVE_KEYS.includes(e.code)) e.preventDefault();
    if (!e.repeat) {
      if (e.code === 'Escape') fire('back');
      if (e.code === 'KeyP') fire('pause');
      if (e.code === 'KeyR') fire('restart');
      if (e.code === 'KeyM') fire('mute');
    }
    if (!driving) {
      const dir = { ArrowUp: -1, ArrowDown: 1, KeyW: -1, KeyS: 1 }[e.code];
      if (dir && !(e.target && e.target.type === 'range')) { e.preventDefault(); fire('menuMove', dir); }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') fire('menuSide', e.code === 'ArrowLeft' ? -1 : 1);
    }
    keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  // ----- Gamepad ------------------------------------------------------------------
  let padPrev = {};
  function readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const v = (i) => (p.buttons[i] ? p.buttons[i].value : 0);
      const hit = (i, name, arg) => { const d = v(i) > 0.5; if (d && !padPrev[i]) { lastDevice = 'pad'; fire(name, arg); } padPrev[i] = d; };
      hit(9, 'pause'); hit(8, 'restart');
      if (!driving) { hit(0, 'confirm'); hit(1, 'back'); hit(12, 'menuMove', -1); hit(13, 'menuMove', 1); hit(14, 'menuSide', -1); hit(15, 'menuSide', 1); }
      const ax = p.axes[0] || 0, dz = 0.12;
      const steer = Math.abs(ax) > dz ? Math.sign(ax) * Math.pow((Math.abs(ax) - dz) / (1 - dz), 1.3) : v(15) - v(14);
      const r = { steer, gas: Math.max(v(7), v(0)), brake: Math.max(v(6), v(1)), boost: v(2) > 0.5 || v(5) > 0.5 };
      if (r.steer || r.gas || r.brake || r.boost) { lastDevice = 'pad'; return r; }
    }
    return null;
  }

  // ----- Touch: slide the left thumb to steer, right thumb for the buttons -----------
  const RANGE = 58; // pixels of thumb travel for full lock
  const touch = { id: null, x0: 0, steer: 0, brake: false, boost: false };
  function initTouch() {
    const zone = document.getElementById('touch-steer'), knob = document.getElementById('touch-knob'), base = document.getElementById('touch-base');
    const box = () => zone.getBoundingClientRect();
    const move = (e) => {
      let dx = e.clientX - touch.x0;
      if (Math.abs(dx) > RANGE) { touch.x0 += dx - Math.sign(dx) * RANGE; dx = Math.sign(dx) * RANGE; } // the centre follows the thumb
      touch.steer = Math.sign(dx) * Math.pow(Math.abs(dx) / RANGE, 1.15);
      base.style.left = touch.x0 - box().left + 'px';
      knob.style.transform = `translate(calc(-50% + ${dx}px), -50%)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (touch.id !== null) return;
      lastDevice = 'touch'; touch.id = e.pointerId; touch.x0 = e.clientX;
      zone.setPointerCapture(e.pointerId);
      base.style.top = e.clientY - box().top + 'px'; base.classList.add('held'); move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === touch.id) move(e); });
    const up = (e) => { if (e.pointerId === touch.id) releaseSteer(); };
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up); zone.addEventListener('lostpointercapture', up);
    [['touch-brake', 'brake'], ['touch-boost', 'boost']].forEach(([id, key]) => {
      const el = document.getElementById(id);
      const set = (v) => (e) => { e.preventDefault(); lastDevice = 'touch'; touch[key] = v; el.classList.toggle('pressed', v); if (v) el.setPointerCapture(e.pointerId); };
      el.addEventListener('pointerdown', set(true)); el.addEventListener('pointerup', set(false)); el.addEventListener('pointercancel', set(false)); el.addEventListener('lostpointercapture', set(false));
    });
    document.addEventListener('gesturestart', (e) => { if (driving) e.preventDefault(); }); // no pinching mid-drive
    document.addEventListener('contextmenu', (e) => { if (driving) e.preventDefault(); });
    // iOS: stop long-press callouts and double-tap zoom over the controls
    document.getElementById('touch-controls').addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }
  function releaseSteer() {
    touch.id = null; touch.steer = 0;
    const base = document.getElementById('touch-base'), knob = document.getElementById('touch-knob');
    base.classList.remove('held'); base.style.left = ''; base.style.top = ''; knob.style.transform = '';
  }

  function clear() {
    keys.clear(); touch.brake = touch.boost = false; releaseSteer();
    document.querySelectorAll('.touch-btn').forEach((b) => b.classList.remove('pressed'));
    state.steer = state.gas = state.brake = 0; state.boost = false;
  }
  // Losing focus only lets go of the keys, or one could stay stuck. Pausing waits
  // until the page is really hidden: focus also moves for a click on another window.
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clear(); fire('hidden'); } });

  // ----- Merge ----------------------------------------------------------------------
  let pad = null;
  function pollPad() { pad = readPad(); }
  function update(dt, autoGas) {
    const ks = (has('ArrowRight', 'KeyD') ? 1 : 0) - (has('ArrowLeft', 'KeyA') ? 1 : 0);
    const analog = touch.steer || (pad ? pad.steer : 0);
    const target = ks || analog;
    // Keys ramp up quickly and spring back even faster; analog input is direct.
    const rate = ks ? (Math.sign(ks) !== Math.sign(state.steer) && state.steer ? 20 : 12) : analog ? 22 : 16;
    state.steer += (target - state.steer) * Math.min(1, rate * dt);
    if (!target && Math.abs(state.steer) < 0.01) state.steer = 0;
    state.brake = Math.max(has('Space', 'ArrowDown', 'KeyS') ? 1 : 0, touch.brake ? 1 : 0, pad ? pad.brake : 0);
    state.gas = Math.max(has('ArrowUp', 'KeyW') ? 1 : 0, pad ? pad.gas : 0, autoGas ? 1 : 0);
    state.boost = has('ShiftLeft', 'ShiftRight', 'KeyX') || touch.boost || !!(pad && pad.boost);
  }

  function vibrate(p) { if (lastDevice === 'touch' && navigator.vibrate) navigator.vibrate(p); }

  return { state, on, update, pollPad, clear, initTouch, vibrate, setDriving(v) { driving = v; }, get device() { return lastDevice; } };
})();
