// Rounds six and seven: shared pieces for the rest of the app.
// Mock only: nothing here talks to a server.

import { escapeHTML, fmtClock, setTicks, isThumb } from './lab.js';
import { ME } from './data.js';

// Dashboard G's cobalt field, for pages that show the singularity.
export const FIELD = { ink: '#ECE6D8', tint: '#3A4FB8', base: '#02030F', glow: 0.72, halftone: 0.6, dot: 5, dust: 0.6, lens: 0.4, spread: 0.3, warp: 0.03 };

const BRAND = `<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.25" fill="#000" stroke="currentColor" stroke-width="1.5"/></svg><span>Dialectic</span>`;
export const ARENA = '../dash-g/index.html';

/** The signed-in top bar. active: 'arena' | 'leaderboard' | 'history' | null. */
export function topBarHTML(active = null) {
  const tab = (id, label) => `<a href="#"${active === id ? ' aria-current="page"' : ''}>${label}</a>`;
  return `
    <a class="brand" href="${ARENA}" aria-label="Dialectic: back to the arena">${BRAND}</a>
    <nav class="tabs" aria-label="Main">${tab('arena', 'Arena')}${tab('leaderboard', 'Leaderboard')}${tab('history', 'History')}</nav>
    <div class="account">
      <a class="upgrade" href="#">Get unlimited debates</a>
      <button class="avatar" type="button" aria-label="Account menu for ${ME.name}" aria-haspopup="menu">${ME.initials}</button>
    </div>`;
}
export function brandHTML() { return `<a class="brand" href="${ARENA}" aria-label="Dialectic: back to the arena">${BRAND}</a>`; }

export function tickLoaderHTML(label = 'Loading') {
  return `<span class="tick-loader" role="img" aria-label="${escapeHTML(label)}">${'<span></span>'.repeat(7)}</span>`;
}

/** A chess clock: side label, name, rating, the time in mono and a row of ticks for time left. */
export function clockHTML(side, pl, { you = false, ticks = 40 } = {}) {
  return `<div class="clock ${side === 'negate' ? 'against' : 'for'}">
    <span class="who">${side === 'negate' ? 'Against' : 'For'} &nbsp;<b>${escapeHTML(pl.name)}</b>${you ? ' (you)' : ''} <span class="num">${pl.elo}</span></span>
    <span class="time" role="timer" aria-label="${escapeHTML(pl.name)}’s clock">05:00</span>
    <div class="ticks" aria-hidden="true">${'<span></span>'.repeat(ticks)}</div>
  </div>`;
}
export function setClock(el, seconds, total, { running = false } = {}) {
  el.querySelector('.time').textContent = fmtClock(seconds);
  setTicks(el.querySelector('.ticks'), Math.max(0, seconds) / total);
  el.classList.toggle('running', running);
  el.classList.toggle('low', seconds <= 20);
}

let toastBox = null;
/** A short notice at the top right. tone: 'neutral' | 'live'. */
export function toast(title, detail = '', { tone = 'neutral', ms = 4200 } = {}) {
  if (!toastBox) {
    toastBox = document.createElement('div');
    toastBox.className = 'toasts';
    toastBox.setAttribute('role', 'status');
    toastBox.setAttribute('aria-live', 'polite');
    document.body.append(toastBox);
  }
  const t = document.createElement('div');
  t.className = `toast ${tone}`;
  t.innerHTML = `<b>${escapeHTML(title)}</b>${detail ? `<span>${escapeHTML(detail)}</span>` : ''}`;
  toastBox.append(t);
  setTimeout(() => t.remove(), ms);
}

/** A sheet from the right with a title and a scrolling body. Returns { body, open(from), close() }. */
export function mountSheet(title) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const d = document.createElement('aside');
  d.className = 'drawer';
  d.setAttribute('aria-label', title);
  d.innerHTML = `<div class="drawer-head"><h2>${escapeHTML(title)}</h2><button class="btn btn-quiet" type="button" data-close>Close</button></div><div class="drawer-body"></div>`;
  document.body.append(scrim, d);
  let opener = null;
  const close = () => { d.classList.remove('open'); scrim.classList.remove('open'); opener?.focus(); };
  d.querySelector('[data-close]').addEventListener('click', close);
  scrim.addEventListener('click', close);
  d.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  return {
    body: d.querySelector('.drawer-body'),
    open(from) { opener = from; d.classList.add('open'); scrim.classList.add('open'); d.querySelector('[data-close]').focus(); },
    close,
    get isOpen() { return d.classList.contains('open'); },
  };
}

/** A small menu button. items: [{ label, note?, action, hidden? } | 'sep']. Returns { render(items) }. */
export function mountMenu(button, menu) {
  let items = [];
  const close = () => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); };
  const open = () => {
    menu.hidden = false; button.setAttribute('aria-expanded', 'true');
    menu.querySelector('button')?.focus();
  };
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  button.addEventListener('click', () => (menu.hidden ? open() : close()));
  menu.addEventListener('click', e => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    close();
    items[Number(b.dataset.i)].action();
  });
  menu.addEventListener('keydown', e => {
    const bs = [...menu.querySelectorAll('button')];
    const i = bs.indexOf(document.activeElement);
    if (e.key === 'Escape') { close(); button.focus(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); bs[(i + 1) % bs.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); bs[(i - 1 + bs.length) % bs.length].focus(); }
  });
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target) && !button.contains(e.target)) close(); });
  return {
    render(next) {
      items = next;
      menu.innerHTML = next.map((it, i) => it === 'sep' ? '<hr>' : it.hidden ? '' :
        `<button type="button" role="menuitem" data-i="${i}">${escapeHTML(it.label)}${it.note ? `<small>${escapeHTML(it.note)}</small>` : ''}</button>`).join('');
    },
  };
}

/**
 * Lab-only: a bar at the bottom right listing a screen's states, so each can be reviewed without
 * playing through. ?state=<id> opens one directly. states: [{ id, label }]. Calls onChange(id).
 * Returns { set(id) } so the page can report state changes it makes itself.
 */
export function stateBar(states, onChange, { initial, thumb } = {}) {
  const q = new URLSearchParams(location.search).get('state');
  // Gallery thumbnails open on a representative state (thumb) rather than a passing one.
  const first = states.some(s => s.id === q) ? q : ((isThumb && thumb) || initial || states[0].id);
  const bar = document.createElement('div');
  bar.className = 'lab-states';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Design lab: screen states');
  bar.innerHTML = `<span class="lbl">State</span>` + states.map(s => `<button type="button" data-id="${s.id}" aria-pressed="false">${escapeHTML(s.label)}</button>`).join('');
  if (!isThumb) {
    document.body.append(bar);
    // Pages reserve this much room at the bottom (var(--lab-h)) so the lab's bars never cover a control.
    const measure = () => {
      const tops = [...document.querySelectorAll('.lab-switch, .lab-states')].map(el => el.getBoundingClientRect().top);
      if (tops.length) document.documentElement.style.setProperty('--lab-h', `${Math.max(0, innerHeight - Math.min(...tops) + 6)}px`);
    };
    requestAnimationFrame(measure);
    addEventListener('resize', measure);
  }
  const mark = id => bar.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  bar.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    mark(b.dataset.id);
    const u = new URL(location.href);
    u.searchParams.set('state', b.dataset.id);
    history.replaceState(null, '', u);
    onChange(b.dataset.id);
  });
  mark(first);
  queueMicrotask(() => onChange(first));
  return { set: mark, get fromUrl() { return q === first; } };
}

/** First sentence of an argument, for places that only have room for a line. */
export function firstSentence(s) {
  const m = s.match(/^.*?[.?!](?=\s|$)/);
  return m ? m[0] : s;
}

/* ---------- Round nine: a page that hasn't loaded, or couldn't ---------- */
let coverEl = null;
/**
 * Covers the page under the top bar while it loads or after it failed to load.
 * showCover(null) hides it. opts: { loading, title, text, actions (HTML) }.
 * An element with data-reload inside the actions reloads the page.
 */
export function showCover(opts) {
  if (!coverEl) {
    coverEl = document.createElement('div');
    coverEl.className = 'cover';
    coverEl.setAttribute('aria-live', 'polite');
    coverEl.addEventListener('click', e => { if (e.target.closest('[data-reload]')) location.reload(); });
    document.body.append(coverEl);
  }
  coverEl.hidden = !opts;
  if (!opts) return;
  coverEl.innerHTML = `<div class="cover-in">
    ${opts.loading ? `<p class="cover-load">${tickLoaderHTML(opts.title)}<span>${escapeHTML(opts.title)}</span></p>` : `<h1>${escapeHTML(opts.title)}</h1>`}
    ${opts.text ? `<p class="cover-text">${escapeHTML(opts.text)}</p>` : ''}
    ${opts.actions ? `<div class="cover-acts">${opts.actions}</div>` : ''}</div>`;
}
