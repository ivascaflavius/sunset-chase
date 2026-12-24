/* =========================================================================
   SUNSET CHASE — errors.js
   When something breaks, say so and offer a way on instead of a frozen
   picture. index.html loads this first, so it also works when another file
   never arrives.
   ========================================================================= */

(() => {
  let shown = false;
  function show(reason) {
    if (shown) return; // a broken loop reports the same thing sixty times a second
    shown = true;
    const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const button = Object.assign(make('button', 'Reload'), { type: 'button', className: 'btn primary', onclick: () => location.reload() });
    const box = document.createElement('div');
    box.className = 'broken';
    box.setAttribute('role', 'alert');
    const version = document.documentElement.dataset.version;
    const details = make('p', [version, reason].filter(Boolean).join(': ').slice(0, 300)); // to quote when reporting it
    details.className = 'soft';
    box.append(make('h2', 'Something went wrong'), make('p', 'Reload to carry on. Your records and settings are safe.'), button, details);
    for (const el of document.body.children) el.inert = true;
    document.body.append(box);
    button.focus();
    window.dispatchEvent(new Event('app-broken')); // stop the loop and the sound
  }

  // Capturing, because a script that fails to load reports only to itself.
  window.addEventListener('error', (e) => {
    if (e.target && e.target.tagName === 'SCRIPT') { show('A file could not be loaded'); return; }
    // Not our fault: pictures, browser extensions and a harmless notice about resizing.
    if (!(e instanceof ErrorEvent) || !(e.filename || '').startsWith(location.origin) || /ResizeObserver/.test(e.message)) return;
    show(e.message);
  }, true);
  // A refusal from the browser (no sound yet, no full screen) isn't a fault.
  window.addEventListener('unhandledrejection', ({ reason }) => {
    if (!(reason instanceof Error) || reason instanceof DOMException || /-extension:/.test(reason.stack || '')) return;
    show(reason.message);
  });
})();
