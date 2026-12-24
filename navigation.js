/* =========================================================================
   SUNSET CHASE — navigation.js
   The Back button on Android and the edge swipe on iPhones. While there's
   something to go back to, one extra history entry (the guard) sits on top;
   Back uses it up instead of leaving. On the bare main menu there's no guard,
   so Back leaves as normal.
   ========================================================================= */

const Navigation = (() => {
  // What Back should do. depth: how many screens are open on top (settings, garage…)
  function backAction({ state, depth }) {
    if (depth > 0) return 'close';
    return { drive: 'pause', pause: 'resume', arrive: 'finish', over: 'menu', ending: 'stay' }[state] || 'exit';
  }

  // where() -> { state, depth }; act(action) performs it.
  function create({ where, act, history = window.history, target = window }) {
    let guarded = !!(history.state && history.state.guard); // left over from before a reload
    let removing = false;

    // Cheap enough to call every frame, so no screen can be forgotten.
    function refresh() {
      if (removing) return; // popstate will call back
      const wanted = backAction(where()) !== 'exit';
      if (wanted && !guarded) { history.pushState({ guard: true }, ''); guarded = true; }
      else if (!wanted && guarded) { removing = true; history.back(); }
    }
    target.addEventListener('popstate', () => {
      guarded = false;
      if (removing) removing = false;
      else { const action = backAction(where()); if (action !== 'exit') act(action); }
      refresh();
    });
    return { refresh };
  }

  return { backAction, create };
})();
