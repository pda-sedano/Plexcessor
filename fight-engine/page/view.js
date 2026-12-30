// Draws one fighter from its state, and plays a short animation for a hit. Knows nothing about turns, modes or winning.
// It never decides anything: throw this file away and the fight still runs.
import { rules, UNKNOWN } from '../engine/fight.js';
import { ADD } from '../engine/rules/dragon.js';
import { num, count } from './words.js';
const INK = '#1d1a1c', FACES = ['#e9b44c', '#58a39b', '#fbf1da', '#e07a56', '#b7c779'];
const ink = (d, fill = 'none', w = 3) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x, y, r, fill = INK, w = 2) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r}" fill="${fill}" stroke="${INK}" stroke-width="${w}"/>`;
const text = (x, y, s, anchor = 'start') => `<text x="${x}" y="${y}" text-anchor="${anchor}">${s}</text>`;

const draw = {
  // Every knot is drawn when a run has at most 7 of them. Longer runs are drawn broken, with their exact length beside the gap.
  tree(s) {
    const { runs } = rules.tree.shape(s), MAX = 7n, rows = runs.reduce((a, r) => a + (r > MAX ? 4 : Number(r)), 0) + runs.length;
    const h = Math.min(30, 300 / rows), side = i => 200 + Math.sin(i * 1.1) * 9;
    let y = 350, i = 0, x = side(0), stem = '', top = '';
    const up = () => { const nx = side(++i), ny = y - h; stem += ink(`M${x} ${y}L${nx} ${ny}`, 'none', 5); x = nx; y = ny; };
    const knot = () => { top += dot(x, y, 4, '#7b4b2a', 1.5); };
    runs.forEach((r, j) => {
      if (r > MAX) {
        knot(); up(); knot(); const y0 = y;
        stem += ink(`M${x - 9} ${y - h * .5}l18 -6M${x - 9} ${y - h * .5 - 8}l18 -6`, 'none', 2.5); const nx = side(i += 2); y -= h * 2; x = nx;
        top += text(x + 26, (y0 + y) / 2 + 6, `run of ${count(r, "knot")}`); knot(); up();
      } else for (let k = 0n; k < r; k++) { knot(); up(); }
      if (j < runs.length - 1) { knot(); stem += ink(`M${x} ${y}q22 -4 34 -${Math.min(16, h)}`, 'none', 4); top += leaf(x + 34, y - Math.min(16, h), 40); up(); }
    });
    return stem + top + leaf(x, y, -20) + pot;
  },
  stack({ n }) {
    const MAX = 11, shown = n > MAX ? MAX : Number(n), h = 34; let out = '', y = 408;
    out += ink('M186 408v16h-10M214 408v16h10', 'none', 5);
    for (let i = 0; i < shown; i++) {
      if (n > MAX && i === 6) { out += ink(`M176 ${y - 8}l48 -6M176 ${y - 18}l48 -6`, 'none', 2.5) + text(236, y - 8, count(n - BigInt(MAX), 'more head')); y -= 26; }
      out += face(200, y, i); y -= h - (n > 9 ? 3 : 0);
    }
    return out + ink(`M182 ${y}l-4 -20 10 11 5 -14 7 13 7 -14 5 14 10 -11 -4 21z`, '#ffb000');
  },
  // One picture per living cell, up to 24, those with most nuclei first. The exact total is printed when there are more.
  // Sleeping outer layers are drawn as shells around them, up to 4.
  cell({ arms, cells, outer }) {
    const all = cells.reduce((a, [hi, lo, n]) => a + (hi - lo + 1n) * n, 0n), MAX = 24, list = [];
    for (const [hi, lo, n] of cells) for (let k = hi; k >= lo && list.length < MAX; k--) for (let i = 0n; i < n && list.length < MAX; i++) list.push(k);
    const shells = outer.slice(0, 4), room = 1 - .1 * shells.length, W = 390 * room - (shells.length ? 50 : 0), T = 380 * room - (shells.length ? 50 : 0);
    const n = list.length, cols = n < 2 ? 1 : n < 7 ? 2 : n < 13 ? 3 : 4, rows = Math.ceil(n / cols), w = W / cols, H = Math.min(w * .8, T / rows), y0 = 200 - H * rows / 2;
    let out = '';
    shells.slice().reverse().forEach((b, i) => { const r = 1 - i * .1; out += arcs(200, 200, 172 * r, 165 * r, Number(b), 22) + `<rect x="${200 - 172 * r}" y="${200 - 165 * r}" width="${344 * r}" height="${330 * r}" rx="${110 * r}" fill="${i % 2 ? '#f3b7a0' : '#c9e6c1'}" stroke="${INK}" stroke-width="3"/>`; });
    list.forEach((k, i) => { out += `<g class="cell" data-k="${k}" transform="translate(${200 - W / 2 + w * (i % cols + .5)} ${y0 + H * (Math.floor(i / cols) + .5)}) scale(${Math.min(w / 130, H / 100, 2.2)})">${blob(k, Number(arms))}</g>`; });
    const notes = [all > MAX && `Showing ${MAX} of ${num(all)} cells`, outer.length > 4 && `Showing 4 of ${outer.length} outer layers`].filter(Boolean);
    return out + text(200, 432, notes.join('. '), 'middle');
  },
  // One row per run of equal segments, the head first. At most 4 segments of a run and 6 runs are drawn, with exact counts beside.
  dragon({ n, segs }) {
    const rows = segs.slice(0, 6), h = Math.min(66, 340 / rows.length), z = Math.min(1, h / 62); let out = text(200, 24, `n = ${num(n)}`, 'middle');
    rows.forEach(([k, m], j) => {
      const y = 62 + j * h, shown = m > 4n ? 3 : Number(m); let x = 74;
      if (!j) out += ink(`M62 ${y - 16}L22 ${y - 12}L10 ${y + 2}L34 ${y + 2}L14 ${y + 12}L62 ${y + 16}z`, '#4f9d69') + dot(40, y - 7, 3);
      for (let i = 0; i < shown; i++, x += 56) out += `<g transform="translate(${x} ${y}) scale(${z})">${piece(k)}</g>`;
      if (m > 4n) out += ink(`M${x} ${y - 10}l6 20M${x + 8} ${y - 10}l6 20`, 'none', 2.5) + text(x + 24, y + 6, `${num(m)} in all`);
    });
    if (segs.length > 6) out += text(200, 432, `${count(segs.slice(6).reduce((a, s) => a + s[1], 0n), 'more segment')} behind these`, 'middle');
    return out;
  },
};
// A dragon segment: spikes on green, a red box with a cross for multiplication, a white bead with a plus for addition.
function piece(k) {
  if (k === ADD) return dot(24, 0, 17, '#fffdf6', 3) + ink('M15 0h18M24 -9v18', 'none', 4);
  if (k === 0) return ink('M0 -16h48v32h-48z', '#e0604c') + ink('M16 -8l16 16M32 -8l-16 16', 'none', 4);
  let s = ink('M8 16v9h-5M38 16v9h-5', 'none', 3) + ink('M0 -14h48v30h-48z', '#4f9d69');
  if (k > 12) return s + `<text x="24" y="7" text-anchor="middle">${k}</text>`;
  for (let i = 0; i < k; i++) { const w = 46 / k; s += ink(`M${1 + i * w} -14l${w / 2} -15 ${w / 2} 15z`, '#e9b44c', 2); }
  return s;
}
const leaf = (x, y, a) => `<g transform="translate(${x} ${y}) rotate(${a})">${ink('M0 0Q-13 -12 0 -28Q13 -12 0 0z', '#6fae3a', 2.5)}</g>`;
const pot = ink('M164 368L172 424h56l8 -56z', '#d9754a') + ink('M157 350h86v18h-86z', '#e88a5c') + dot(188, 388, 6, '#fff') + dot(212, 388, 6, '#fff') + dot(189, 389, 2) + dot(213, 389, 2) + ink('M190 405q10 8 20 0') + ink('M184 424v12h-8M216 424v12h8', 'none', 4);
const face = (x, y, i) => ink(`M${x - 21} ${y - 31}h42l1 30h-44z`, FACES[i % 5])
  + (i % 2 ? dot(x - 8, y - 20, 4, '#fff') + dot(x + 8, y - 20, 4, '#fff') + dot(x - 8, y - 20, 1) + dot(x + 8, y - 20, 1) : ink(`M${x - 13} ${y - 23}l9 4M${x + 13} ${y - 23}l-9 4`))
  + ink(i % 3 ? `M${x - 9} ${y - 8}h18` : `M${x - 10} ${y - 11}l5 5 5 -5 5 5 5 -5`, 'none', 2.5);
function arcs(x, y, rx, ry, arms, long) {
  let s = '';
  for (let i = 0; i < arms; i++) { const a = -Math.PI / 2 + (i + .5) / arms * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), q = Math.max(Math.abs(c) ** 4 + Math.abs(d) ** 4, .1) ** -.25; s += ink(`M${x + c * rx * q * .96} ${y + d * ry * q * .96}q${c * long * .8 - d * 9} ${d * long * .8 + c * 9} ${c * long * 1.3} ${d * long * 1.3}`, 'none', 3); }
  return s;
}
function blob(k, arms) {
  let s = '';
  for (let i = 0; i < arms; i++) { const a = -Math.PI + (i + .5) / arms * Math.PI * 2, c = Math.cos(a), d = Math.sin(a); s += ink(`M${c * 42} ${d * 24}q${c * 14 - d * 7} ${d * 12 + c * 7} ${c * 18} ${d * 18}`, 'none', 2.5); }
  s += ink('M-44 2C-46 -20 -20 -26 2 -23S46 -24 45 0 24 27 0 24 -42 24 -44 2z', '#a9d8ce');
  if (k > 12n) { const t = num(k); return s + `<text x="0" y="0" text-anchor="middle"${t.length > 11 ? ' style="font-size:12px"' : ''}>${t}</text><text x="0" y="15" text-anchor="middle">nuclei</text>`; }
  k = Number(k);
  const per = Math.min(k, 6), rows = Math.ceil(k / 6);
  for (let i = 0; i < k; i++) { const row = Math.floor(i / 6), here = Math.min(per, k - row * 6); s += dot((i % 6 - (here - 1) / 2) * 12, (row - (rows - 1) / 2) * 14, 4.5, '#7a3b8f', 1.5); }
  return s;
}

export function createView(svg, { onAim } = {}) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let until = 0;
  svg.addEventListener('click', e => { const g = e.target.closest('.cell'); onAim?.(g ? BigInt(g.dataset.k) : undefined); });
  return {
    get busy() { return performance.now() < until; },
    show(kind, state, canAim) {
      svg.innerHTML = state === UNKNOWN ? text(200, 220, 'Still alive', 'middle') : state ? draw[kind](state) : text(200, 220, 'Dead', 'middle');
      svg.classList.toggle('aim', !!canAim);
    },
    flinch(ms = 260) {
      if (calm) return; until = performance.now() + ms;
      svg.animate([{ transform: 'none' }, { transform: 'translateX(12px) rotate(2deg)' }, { transform: 'translateX(-7px) rotate(-1deg)' }, { transform: 'none' }], ms);
    },
  };
}
