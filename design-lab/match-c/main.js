import { mountSwitcher, motionAllowed, setTicks } from '../shared/lab.js';
import { clamp, seg, lerp } from '../shared/scroll.js';
import { mountMatch } from '../shared/match.js';
import { roomUrl } from '../shared/journey.js';

mountSwitcher('match-c');

const $ = id => document.getElementById(id);
const main = $('main'), voidEl = $('void'), prop = $('v-prop');
const count = $('v-count'), ticks = $('count-ticks');
const rims = [$('rim-me'), $('rim-opp')];
const blackout = $('blackout'), afterHold = $('after-hold');
ticks.innerHTML = '<span></span>'.repeat(30);
$('go-room').href = roomUrl();
let raf = 0, timer = 0;

/* Timing, in seconds from the moment the opponent is found. The names settle while the ticks fill
   (Match A); the pull starts a beat before the last tick, so counting down and falling in are one
   movement (Match B). */
const TICKS_AT = 0.8, TICKS = 2.3, PULL = 2.95, PUSH = 3.3, END = 4.25;

function reset() {
  cancelAnimationFrame(raf); clearTimeout(timer);
  main.classList.remove('met', 'pulling');
  count.hidden = true;
  afterHold.hidden = true;
  blackout.classList.remove('on');
  prop.style.cssText = '';
  rims.forEach(r => { r.style.cssText = ''; r.classList.remove('riding'); });
}

const api = mountMatch({
  onLeave: reset,
  onFound({ hold, field, place, geo, ROOM }) {
    reset();
    $('v-mode').textContent = 'Opponent found';
    prop.textContent = ROOM.proposition;
    $('v-sub').textContent = 'Quick play chose your sides. Five minutes each.';
    place({ scale: 1.04, disperse: 0 }, true);
    const g = geo();
    const top = main.getBoundingClientRect().top;
    main.style.setProperty('--off', `${g.R * 1.42 + 24}px`);
    main.style.setProperty('--cy', `${g.y - top}px`);
    requestAnimationFrame(() => main.classList.add('met'));
    count.hidden = false;
    setTicks(ticks, 0);

    const enter = () => {
      if (hold) { afterHold.hidden = false; $('go-room').focus({ preventScroll: true }); }
      else timer = setTimeout(() => { location.href = roomUrl(); }, 60);
    };

    // Without motion: no fall. The meeting holds with the ticks full, then the room opens.
    if (!motionAllowed()) {
      setTicks(ticks, 1);
      if (hold) $('v-act').innerHTML = `<a class="v-btn primary" href="${roomUrl()}">Go to the debate room</a>`;
      else timer = setTimeout(() => { location.href = roomUrl(); }, 1600);
      return;
    }

    const cover = Math.hypot(innerWidth, innerHeight) / g.R * 0.62;
    const wide = matchMedia('(min-width: 761px)').matches;
    const t0 = performance.now();
    const step = now => {
      const t = (now - t0) / 1000;
      setTicks(ticks, clamp((t - TICKS_AT) / TICKS));

      if (t >= PULL) {
        main.classList.add('pulling');
        // The proposition is drawn into the void.
        const pk = seg(t, PULL, PULL + 0.62), pull = pk * pk;
        prop.style.transform = `scale(${lerp(1, 0.05, pull).toFixed(3)})`;
        prop.style.filter = `blur(${(pull * 5).toFixed(2)}px)`;
        prop.style.opacity = (1 - pull).toFixed(3);
        // The ring inhales, then opens past the edges of the screen.
        const push = seg(t, PUSH, END - 0.05), k = push * push * push;
        const inhale = Math.sin(Math.PI * seg(t, PULL, PUSH + 0.15)) * 0.05;
        const scale = lerp(1.04 - inhale, cover, k);
        field.set({ x: g.x, y: g.y, radius: g.R * scale, disperse: lerp(-0.3 * clamp(pk * 1.4), 0, push) }, true);
        // The names ride the rim outward and are lost past the edges.
        rims.forEach(r => {
          r.classList.add('riding');
          if (wide) r.style.setProperty('--off', `${g.R * scale * 1.42 + 24}px`);
          r.style.opacity = clamp(1 - push * 1.5).toFixed(3);
        });
      }
      if (t < END) { raf = requestAnimationFrame(step); return; }
      blackout.classList.add('on');
      enter();
    };
    raf = requestAnimationFrame(step);
  },
});

$('replay').addEventListener('click', () => api.show('found', { fromBar: true }));
