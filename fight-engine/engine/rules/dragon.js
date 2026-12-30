// Stage 2, Knuth's dragon. Always slashed at the leftmost segment. The dragon keeps a count n, which starts at 1 unless set.
//   k spikes (k >= 1):       becomes n segments with k-1 spikes, and n goes back to 1
//   no spikes (multiply):    becomes 3n addition segments, and n goes back to 0
//   addition segment:        drops off, and n goes up by 1
// So a multiply segment turns n into 3n, and m segments with k spikes turn 1 into 3 (k+1 up-arrows) m.
// One segment with k spikes turns a starting n of 3 into 3 (k up-arrows) 3.
//
// State: { n, segs } with segs = [[spikes, count], ...] from the left; ADD marks addition segments.
import { MAXBITS, bits, plusSize, dragonSize, timesSize } from '../big.js';
export const ADD = -1;
const put = (segs, k, count) => { if (count) { if (segs[0]?.[0] === k) segs[0] = [k, segs[0][1] + count]; else segs.unshift([k, count]); } return segs; };
const cut = (segs, count = 1n) => { const [k, m] = segs[0]; return m > count ? [[k, m - count], ...segs.slice(1)] : segs.slice(1); };

// Slash m segments with k spikes and everything they turn into: { hits, n }, or null once it takes more than 2^max hits
function clear(k, m, n, max) {
  if (k === ADD) return { hits: m, n: n + m };
  if (k === 0) {
    if (m > max) return null;
    const p = 3n ** m, hits = m + 3n * n * (p - 1n) / 2n; return bits(hits) > max ? null : { hits, n: n * p };
  }
  let hits = 0n;
  for (; m > 0n; m--) {
    const r = clear(k - 1, n, 1n, max); if (!r) return null;
    hits += r.hits + 1n; n = r.n; if (bits(hits) > max) return null;
  }
  return { hits, n };
}
export const dragon = {
  kind: 'dragon',
  create({ spikes, n = 1 }) {                   // spikes of each segment, left to right, and the starting count
    if (!spikes?.length || spikes.some(k => !Number.isInteger(k) || k < 0)) throw Error('A dragon needs at least one segment, each with a whole number of spikes.');
    n = BigInt(n); if (n < 1n) throw Error('A dragon\'s n must start at 1 or more.');
    return { n, segs: [...spikes].reverse().reduce((s, k) => put(s, k, 1n), []) };
  },
  hit({ n, segs }) {
    const k = segs[0][0]; let rest = cut(segs), change;
    if (k === ADD) { change = { type: 'add', n: n + 1n }; n += 1n; }
    else if (k === 0) { change = { type: 'multiply', into: 3n * n }; rest = put(rest, ADD, 3n * n); n = 0n; }
    else { change = { type: 'spikes', spikes: k, into: n }; rest = put(rest, k - 1, n); n = 1n; }
    return { state: rest.length ? { n, segs: rest } : null, change };
  },
  life({ n, segs }) {
    let hits = 0n;
    for (const [k, m] of segs) { const r = clear(k, m, n, MAXBITS); if (!r) return null; hits += r.hits; n = r.n; }
    return hits;
  },
  // (final n) <= hits on spiked and multiply segments <= 1.5 * c_k * (final n), with c_0 = 4/3 and c_k = 1/3 + 1.5*c_(k-1)
  bounds(s) {
    const exact = dragon.life(s); if (exact !== null) return exact;
    let { n, segs } = s, extra = 0n;
    if (segs[0][0] === ADD) { extra = segs[0][1]; n += extra; segs = segs.slice(1); }
    let size = n, top = 4n, bottom = 3n;
    for (const [k, m] of segs) { const r = typeof size === 'bigint' ? clear(k, m, size, MAXBITS) : null; size = r ? r.n : dragonSize(k, m, size); }
    for (let i = Math.max(...segs.map(x => x[0])); i > 0; i--) { top = 2n * bottom + 9n * top; bottom *= 6n; }
    const hi = timesSize(size, 3n * top, 2n * bottom).hi, sharp = !!size.sharp && !extra;
    return sharp ? { lo: size.lo, hi, sharp } : plusSize({ lo: timesSize(size, 1n, 1n).lo, hi }, extra);
  },
  skip({ n, segs }, _round, hits) {
    let left = hits; const go = r => { left -= r.hits; n = r.n; };
    while (left > 0n && segs.length) {
      const [k, m] = segs[0], max = bits(left);
      let r = clear(k, m, n, max); if (r && r.hits <= left) { go(r); segs = segs.slice(1); continue; }
      if (k === ADD) { segs = cut(segs, left); n += left; left = 0n; break; }
      r = clear(k, 1n, n, max); if (r && r.hits <= left) { go(r); segs = cut(segs); continue; }
      const h = dragon.hit({ n, segs }).state; left--; if (!h) { segs = []; break; } ({ n, segs } = h);
    }
    return { state: segs.length ? { n, segs } : null, used: hits - left };
  },
};
