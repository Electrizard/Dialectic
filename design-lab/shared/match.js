// Round six: the queue, from Dashboard G's search onward. Matches A and B share the searching
// state, the void and the queue error; each page choreographs the moment an opponent is found.

import { createSingularity } from './singularity.js';
import { fmtClock, mockSearch } from './lab.js';
import { FIELD, topBarHTML, stateBar, ARENA } from './app.js';
import { ME, OPP, ROOM } from './data.js';

export const MATCH_STATES = [
  { id: 'searching', label: 'Searching' },
  { id: 'found', label: 'Found' },
  { id: 'error', label: 'Couldn’t join' },
];
export const ROOM_URL = '../room-a/index.html?state=opening';

/**
 * mountMatch({ id, onFound(api), onLeave() }) -> api
 * The page needs: header#top, canvas#cosmos, .void#void with #v-mode, #v-prop, #v-sub, #v-meta,
 * #v-act (a container for buttons). api: { field, voidEl, geo(), place(state, immediate), show(id) }.
 */
export function mountMatch({ onFound, onLeave }) {
  const $ = id => document.getElementById(id);
  $('top').innerHTML = topBarHTML('arena');
  const voidEl = $('void'), vMode = $('v-mode'), vProp = $('v-prop'), vSub = $('v-sub'), vMeta = $('v-meta'), vAct = $('v-act');
  const field = createSingularity($('cosmos'), FIELD);

  const geo = () => {
    const r = voidEl.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, R: r.width / 2 };
  };
  let look = { scale: 1, disperse: 0 };
  function place(next, immediate = false) {
    if (next) look = { ...look, ...next };
    const g = geo();
    field.setStyle({ spread: Math.min(0.2, 30 / g.R) });
    field.set({ x: g.x, y: g.y, radius: g.R * look.scale, disperse: look.disperse, dissolve: 0, fade: 1 }, immediate);
  }
  addEventListener('resize', () => place(null, true));

  let cancel = () => {};
  // fromBar: the state was opened from the lab's state bar, so the found sequence holds at its end
  // instead of leaving for the room.
  function show(id, { fromBar = false } = {}) {
    cancel(); cancel = () => {};
    onLeave?.();
    voidEl.className = `void ${id}`;
    if (id === 'searching') {
      vMode.textContent = 'Searching';
      vProp.textContent = `Opponents near ${ME.elo}`;
      vSub.textContent = 'Quick play. Dialectic chooses the proposition and your side.';
      vMeta.textContent = '00:00';
      vAct.innerHTML = '<button class="v-btn" type="button" data-act="cancel">Cancel search</button>';
      place({ scale: 0.9, disperse: -0.28 });
      cancel = mockSearch({
        seconds: 6,
        onTick: s => { vMeta.textContent = fmtClock(s); },
        onFound: () => { bar.set('found'); swapUrl('found'); show('found', { fromBar: false }); },
      });
    } else if (id === 'error') {
      vMode.textContent = 'Couldn’t join the queue';
      vProp.textContent = '';
      vSub.textContent = 'The connection dropped before the search started. Check your connection, then try again.';
      vMeta.textContent = '';
      vAct.innerHTML = '<button class="v-btn primary" type="button" data-act="retry">Try again</button><a class="v-link" href="' + ARENA + '">Back to the arena</a>';
      place({ scale: 0.96, disperse: 0.12 });
    } else if (id === 'found') {
      vMeta.textContent = '';
      vAct.innerHTML = '';
      onFound({ hold: fromBar, ...api });
    }
  }
  voidEl.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'cancel') location.href = ARENA;
    if (b.dataset.act === 'retry') { bar.set('searching'); swapUrl('searching'); show('searching'); }
  });

  const api = { field, voidEl, geo, place, show, $, ME, OPP, ROOM };
  const bar = stateBar(MATCH_STATES, id => show(id, { fromBar: true }), { thumb: 'found' });
  document.fonts.ready.then(() => place(null, true));
  place(null, true);
  return api;
}

function swapUrl(id) {
  const u = new URL(location.href);
  u.searchParams.set('state', id);
  history.replaceState(null, '', u);
}
