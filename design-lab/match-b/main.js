import { mountSwitcher, motionAllowed } from '../shared/lab.js';
import { clamp, seg, lerp, easeInOut } from '../shared/scroll.js';
import { clockHTML, setClock } from '../shared/app.js';
import { mountMatch, ROOM_URL } from '../shared/match.js';

mountSwitcher('match-b');

const main = document.getElementById('main');
const emerge = document.getElementById('emerge');
const arrive = document.getElementById('arrive');
const aAct = document.getElementById('a-act');
let raf = 0, timer = 0;

function reset() {
  cancelAnimationFrame(raf); clearTimeout(timer);
  arrive.hidden = true; arrive.classList.remove('in');
  aAct.innerHTML = '';
  emerge.style.setProperty('--eo', '0');
}

mountMatch({
  onLeave: reset,
  onFound({ hold, field, place, geo, ROOM, ME, OPP }) {
    reset();
    document.getElementById('e-prop').textContent = ROOM.proposition;
    document.getElementById('a-prop').textContent = ROOM.proposition;
    const clocks = document.getElementById('a-clocks');
    clocks.innerHTML = clockHTML('affirm', ME, { you: true }) + clockHTML('negate', OPP);
    clocks.querySelectorAll('.clock').forEach(c => setClock(c, 300, 300));
    const g = geo();
    main.style.setProperty('--cy', `${g.y - main.getBoundingClientRect().top}px`);
    place({ scale: 1.04, disperse: 0 });

    const cover = Math.hypot(innerWidth, innerHeight) / g.R * 0.62;
    const finish = () => {
      arrive.hidden = false;
      requestAnimationFrame(() => arrive.classList.add('in'));
      if (hold) aAct.innerHTML = `<a class="btn btn-primary" href="${ROOM_URL}">Go to the debate room</a>`;
      else timer = setTimeout(() => { location.href = ROOM_URL; }, 1900);
    };
    if (!motionAllowed()) { finish(); return; }

    const t0 = performance.now();
    const step = now => {
      const t = (now - t0) / 1000;
      // The proposition rises over the void, holds, then is drawn in.
      const inK = easeInOut(seg(t, 0, 0.6)), outK = seg(t, 1.7, 2.6);
      const pull = outK * outK;
      emerge.style.setProperty('--eo', (inK * (1 - pull)).toFixed(3));
      emerge.style.setProperty('--es', lerp(lerp(0.92, 1, inK), 0.04, pull).toFixed(3));
      emerge.style.setProperty('--eb', (pull * 5).toFixed(2));
      // Then the camera follows it in: the ring opens past the edges of the screen.
      const push = seg(t, 2.35, 3.25);
      const k = push * push * push;
      field.set({ x: g.x, y: g.y, radius: g.R * lerp(1.04, cover, k), disperse: lerp(-0.3 * clamp(outK * 1.4), 0, push) }, true);
      if (t < 3.3) { raf = requestAnimationFrame(step); return; }
      finish();
    };
    raf = requestAnimationFrame(step);
  },
});
