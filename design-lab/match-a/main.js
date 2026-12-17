import { mountSwitcher, motionAllowed, setTicks } from '../shared/lab.js';
import { mountMatch, ROOM_URL } from '../shared/match.js';

mountSwitcher('match-a');

const main = document.getElementById('main');
const count = document.getElementById('v-count');
const ticks = document.getElementById('count-ticks');
const label = document.getElementById('count-label');
ticks.innerHTML = '<span></span>'.repeat(30);
let raf = 0, timer = 0;

const api = mountMatch({
  onLeave() {
    cancelAnimationFrame(raf); clearTimeout(timer);
    main.classList.remove('met');
    count.hidden = true;
  },
  onFound({ hold, place, geo, $, ROOM }) {
    $('v-mode').textContent = 'Opponent found';
    $('v-prop').textContent = ROOM.proposition;
    $('v-sub').textContent = 'Quick play chose your sides. Five minutes each.';
    place({ scale: 1.04, disperse: 0 });
    // The names travel out to the rim, a little outside the ring's light.
    const g = geo();
    main.style.setProperty('--off', `${g.R * 1.42 + 24}px`);
    main.style.setProperty('--cy', `${g.y - main.getBoundingClientRect().top}px`);
    requestAnimationFrame(() => main.classList.add('met'));

    count.hidden = false;
    label.textContent = 'Opening the debate';
    setTicks(ticks, 0);
    const DUR = 3000, t0 = performance.now() + (motionAllowed() ? 900 : 0);
    const step = now => {
      const k = Math.max(0, Math.min(1, (now - t0) / DUR));
      setTicks(ticks, k);
      if (k < 1) { raf = requestAnimationFrame(step); return; }
      if (hold) {
        label.textContent = 'Your clock starts when the room opens.';
        $('v-act').innerHTML = `<a class="v-btn primary" href="${ROOM_URL}">Go to the debate room</a>`;
      } else {
        timer = setTimeout(() => { location.href = ROOM_URL; }, 250);
      }
    };
    raf = requestAnimationFrame(step);
  },
});
