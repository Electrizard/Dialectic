// Sample D's balance: a beam pivoting on the singularity, a pan for each side,
// and halftone dots dropped into the pans: 20 split by the judge's margin, or, for verdicts
// saved before December 2026, one for every level awarded.
// Draws into a 900 x 230 viewBox; the pivot is at (450, 70), so a fulcrum element
// positioned at 50% / (97 / 230) carries the void.

export const PIVOT = [450, 70];
const ARM = 340;

// tilt (degrees, positive drops the right pan) overrides the angle the dots would give: the
// judge's margin sets it, and forfeits tip the beam without a judgment.
/** How far the lower pan's name hangs below the 230-high drawing at a tilt, in its units. @param {number} tilt */
export const beamDrop = (tilt) => Math.max(0, PIVOT[1] + Math.sin(Math.abs(tilt) * Math.PI / 180) * ARM + 92 + 26 + 8 - 230);

/** @param {number} aff @param {number} neg @param {string[]} names @param {number | null} [tilt] */
export function beamSVG(aff, neg, names, tilt = null) {
  const ang = (tilt ?? (neg - aff) * 2.2) * Math.PI / 180;
  const ends = [-1, 1].map(s => [PIVOT[0] + Math.cos(ang) * ARM * s, PIVOT[1] + Math.sin(ang) * ARM * s]);
  const pans = ends.map(([x, y]) => [x, y + 92]);
  const dots = (count, [x, y], cls) => {
    let out = '';
    const whole = Math.floor(count), part = count - whole;
    for (let i = 0; i < Math.ceil(count); i++) {
      const row = Math.floor(i / 6), col = i % 6;
      const o = i < whole ? 1 : part;
      out += `<circle class="pan-dot ${cls}" cx="${(x - 32.5 + col * 13 + (row % 2) * 6.5).toFixed(1)}" cy="${(y - 7 - row * 11 - (1 - o) * 14).toFixed(1)}" r="4.2" opacity="${o.toFixed(2)}"/>`;
    }
    return out;
  };
  return `
    <line class="beam" x1="${ends[0][0].toFixed(1)}" y1="${ends[0][1].toFixed(1)}" x2="${ends[1][0].toFixed(1)}" y2="${ends[1][1].toFixed(1)}"/>
    ${ends.map(([x, y], i) => `<line class="string" x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${pans[i][0].toFixed(1)}" y2="${pans[i][1].toFixed(1)}"/>
      <line class="pan" x1="${(pans[i][0] - 52).toFixed(1)}" y1="${pans[i][1].toFixed(1)}" x2="${(pans[i][0] + 52).toFixed(1)}" y2="${pans[i][1].toFixed(1)}"/>`).join('')}
    ${dots(aff, pans[0], '')}${dots(neg, pans[1], 'n')}
    <text class="pan-name" x="${pans[0][0].toFixed(1)}" y="${(pans[0][1] + 26).toFixed(1)}" text-anchor="middle">${names[0]}</text>
    <text class="pan-name n" x="${pans[1][0].toFixed(1)}" y="${(pans[1][1] + 26).toFixed(1)}" text-anchor="middle">${names[1]}</text>`;
}
