// A disposal scope for imperative visual code mounted inside React.
// Every listener, observer, timer and cleanup registered here is released by dispose(), so a
// page can be mounted and unmounted any number of times without leaking work.

export function createScope() {
  const cleanups = [];
  const timers = new Set();
  let dead = false;
  return {
    get dead() { return dead; },
    /** Run fn when the scope is disposed. */
    add(fn) { if (dead) fn(); else cleanups.push(fn); },
    on(target, type, fn, options) {
      target.addEventListener(type, fn, options);
      cleanups.push(() => target.removeEventListener(type, fn, options));
    },
    timeout(fn, ms) {
      const id = setTimeout(() => { timers.delete(id); if (!dead) fn(); }, ms);
      timers.add(id);
      return id;
    },
    observe(observer) { cleanups.push(() => observer.disconnect()); return observer; },
    dispose() {
      if (dead) return;
      dead = true;
      for (const id of timers) clearTimeout(id);
      timers.clear();
      for (const fn of cleanups.splice(0).reverse()) {
        try { fn(); } catch (e) { console.warn('visual cleanup failed', e); }
      }
    },
  };
}
