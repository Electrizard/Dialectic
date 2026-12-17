// Round-two dashboards: shared mock behaviour. Nothing here talks to a server.

import { escapeHTML, fmtDelta, inviteCode, mockSearch } from './lab.js';
import { CATEGORIES, TOPICS, PLAYER, RECENT, RESULT_LABEL } from './data.js';

export const FORM = ['w', 'l', 'w', 'w', 'd', 'w', 'l', 'w', 'w', 'w'];

export function segmented(el, onChange) {
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !el.contains(b)) return;
    el.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    onChange?.(b);
  });
}

export function formHTML() {
  const won = FORM.filter(f => f === 'w').length, lost = FORM.filter(f => f === 'l').length, drawn = FORM.filter(f => f === 'd').length;
  return `<div class="form" role="img" aria-label="Last ten rated results: ${won} won, ${lost} lost, ${drawn} drawn">${FORM.map(f => `<i class="${f}"></i>`).join('')}</div>`;
}

export function allowanceHTML() {
  return `<div class="allowance" aria-hidden="true">${Array.from({ length: PLAYER.dailyLimit }, (_, i) => `<i class="${i < PLAYER.debatesToday ? 'used' : ''}"></i>`).join('')}</div>`;
}

export function recentHTML(n = 4) {
  return RECENT.slice(0, n).map(r => `
    <li><span class="r ${r.result}">${RESULT_LABEL[r.result]}</span>
      <span class="o"><b>${r.opponent}</b><span>${escapeHTML(r.proposition)}</span></span>
      <span class="d ${r.delta > 0 ? 'up' : ''}">${r.result === 'no-contest' || r.delta === null ? 'Unrated' : fmtDelta(r.delta)}</span></li>`).join('');
}

/** Wires a "Create invite link" button that swaps itself for a mock link. */
export function wireInvite(out) {
  out.addEventListener('click', e => {
    if (e.target.id === 'create') {
      const code = inviteCode();
      out.innerHTML = `
        <code>${location.host}/custom-game/${code}</code>
        <button class="btn btn-secondary" type="button" id="copy">Copy link</button>
        <small>Works for 24 hours. The debate starts when they join.</small>`;
    } else if (e.target.id === 'copy') {
      navigator.clipboard?.writeText(out.querySelector('code').textContent).catch(() => {});
      e.target.textContent = 'Copied';
    }
  });
}

/** A sheet listing all thirty propositions, filterable by field. onPick(topic) fires on choice. */
export function mountDrawer(onPick) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const d = document.createElement('aside');
  d.className = 'drawer';
  d.setAttribute('aria-labelledby', 'drawer-title');
  d.innerHTML = `
    <div class="drawer-head"><h2 id="drawer-title">All propositions</h2><button class="btn btn-quiet" type="button" data-close>Close</button></div>
    <div class="drawer-cats" role="group" aria-label="Filter by field">
      <button class="chip" type="button" aria-pressed="true" data-cat="">All</button>
      ${CATEGORIES.map(c => `<button class="chip" type="button" aria-pressed="false" data-cat="${escapeHTML(c)}">${escapeHTML(c)}</button>`).join('')}
    </div>
    <ul class="drawer-list"></ul>`;
  document.body.append(scrim, d);
  const list = d.querySelector('.drawer-list');
  const render = cat => {
    list.innerHTML = TOPICS.filter(t => !cat || t.category === cat).map(t => `
      <li><button type="button" data-prop="${escapeHTML(t.proposition)}"><span class="c">${escapeHTML(t.category)}</span><span class="p">${escapeHTML(t.proposition)}</span></button></li>`).join('');
  };
  render('');
  segmented(d.querySelector('.drawer-cats'), b => render(b.dataset.cat));
  let opener = null;
  const close = () => { d.classList.remove('open'); scrim.classList.remove('open'); opener?.focus(); };
  d.querySelector('[data-close]').addEventListener('click', close);
  scrim.addEventListener('click', close);
  d.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  list.addEventListener('click', e => {
    const b = e.target.closest('button[data-prop]');
    if (!b) return;
    onPick(TOPICS.find(t => t.proposition === b.dataset.prop));
    close();
  });
  return {
    open(from) { opener = from; d.classList.add('open'); scrim.classList.add('open'); d.querySelector('[data-close]').focus(); },
  };
}

/**
 * Mock ranked matchmaking with three states: idle, searching, found.
 * onState(state, detail) is called for each change; returns { start, cancel, get state }.
 */
export function matchmaker(onState) {
  let state = 'idle', cancel = null, timer = 0;
  const set = (s, d) => { state = s; onState(s, d); };
  return {
    get state() { return state; },
    start() {
      if (state !== 'idle') return;
      set('searching', { seconds: 0 });
      cancel = mockSearch({
        onTick: s => state === 'searching' && onState('searching', { seconds: s }),
        onFound: o => { set('found', o); timer = setTimeout(() => set('idle'), 3400); },
      });
    },
    cancel() { cancel?.(); clearTimeout(timer); set('idle'); },
  };
}
