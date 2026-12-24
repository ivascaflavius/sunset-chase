/* =========================================================================
   SUNSET CHASE — updates.js
   Installing the game, and moving to a newer version from the main menu,
   never in the middle of a drive. The offline copy itself lives in sw.js.
   ========================================================================= */

const Updates = (() => {
  let registration = null, switching = false, installEvent = null, changed = () => {};
  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

  // Local copies (which have a port) skip the offline copy, so an edited file is
  // always what you see. Add ?sw to the address to try it anyway.
  const isPublished = () => location.port === '' || /[?&]sw\b/.test(location.search);
  const isInstalled = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && !document.fullscreenElement || navigator.standalone === true;
  // Every browser on an iPhone or iPad adds to the Home Screen by hand.
  const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const canInstall = () => !isInstalled() && (!!installEvent || isApple());

  // onChange: an update is ready, or installing has become possible.
  async function start(onChange) {
    changed = onChange;
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; changed(); });
    window.addEventListener('appinstalled', () => {
      installEvent = null;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // ask to keep the records
      changed();
    });
    if (!('serviceWorker' in navigator) || !isPublished()) return;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (switching) location.reload(); });
    try { registration = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); } catch (e) { return; } // refused in private windows: still works online
    registration.addEventListener('updatefound', () => { if (registration.installing) registration.installing.addEventListener('statechange', () => changed()); });
    changed();
    look();
  }

  // The first ever visit has nothing to update from.
  const ready = () => !!(registration && registration.waiting && navigator.serviceWorker.controller);
  const look = () => { if (registration) registration.update().catch(() => {}); };

  // Reloads into the new version. False if another tab is in the way.
  async function apply() {
    const channel = new MessageChannel();
    const answer = new Promise((resolve) => { channel.port1.onmessage = (e) => resolve(e.data); });
    switching = true;
    registration.waiting.postMessage('switch', [channel.port2]);
    const agreed = await Promise.race([answer, wait(2000)]);
    if (!agreed) switching = false;
    return !!agreed;
  }

  // 'asked', or 'by hand' when the player has to do it from the browser's own menu.
  async function install() {
    if (!installEvent) return 'by hand';
    const e = installEvent;
    installEvent = null; // it can only be used once
    e.prompt();
    await e.userChoice;
    changed();
    return 'asked';
  }

  return { start, ready, look, apply, install, canInstall };
})();
