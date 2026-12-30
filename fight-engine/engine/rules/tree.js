// The player's tree: the repaired Plexydra rule, for trees below w^w (at most two children per knot, second child a leaf).
//
// State: { c, whole }. The tree's ordinal is ... + w^2*c[2] + w*c[1] + c[0], with no zero on the end. { c: [] } is a bare
// leaf, which is still alive and dies on the next hit. whole[i] <= c[i] counts the w^i pieces that no hit has ever opened;
// the rest is the cracked part, always the smallest end of the tree. whole only matters to capped damage.
//
// Closed forms used by skip, with p = round + 1 (checked against the real tree rule in test/):
//   a plain knot takes p to p + 1;
//   a w^k with something larger or equal in front of it takes p to f_k(p), where f_0(p) = p + 1, f_k(p) = f_(k-1) applied p times.
import { growExact, grow, plusSize, atMost, bits } from '../big.js';
const trim = c => { while (c.length && !c.at(-1)) c.pop(); return c; };
const lowest = c => c.findIndex(x => x > 0n);

const less = (c, whole, k, by = 1n) => { c[k] -= by; if (whole[k] > c[k]) whole[k] = c[k]; };       // remove pieces, cracked ones first
const pack = (c, whole) => ({ c: trim(c), whole: trim(whole) });

// One literal step in round r (r = the counter n in the Plexydra Game). c is changed in place and is not a bare leaf.
function step(c, whole, r) {
  const k = lowest(c); less(c, whole, k);
  if (!k) { trim(c); return { type: 'knot' }; }
  const last = !c.some(x => x);
  for (let i = 0; i < k; i++) c[i] = r;         // everything below w^k was empty, so this is all new growth
  if (last) c[k - 1] = k === 1 ? r + 1n : r + 2n;
  trim(c);
  return { type: 'sprout', power: k, grew: c.slice(0, k) };
}
const alone = (k, p) => {                       // a last w^k with nothing in front of it, k >= 1: p when only a bare leaf is left
  for (; k > 1; k--) p = grow(k - 1, plusSize(p, 1n), p);
  return plusSize(grow(1, 1n, p), 1n);
};
// p after everything in c has gone, when something stands in front of it
const behind = (c, p) => c.reduce((p, m, k) => m ? grow(k, m, p) : p, p);
export const tree = {
  kind: 'tree',
  create({ c }) {                               // coefficients, smallest power first
    c = c.map(BigInt);
    if (c.some(x => x < 0n)) throw Error('A tree cannot have a negative number of pieces.');
    trim(c); return { c, whole: trim(c.map((x, i) => i ? x : 0n)) };
  },
  hit({ c, whole }, round) {
    if (!c.length) return { state: null, change: { type: 'last' } };
    const next = c.slice(), left = whole.slice(), change = step(next, left, round);
    return { state: pack(next, left), change };
  },
  // Hits to kill it from this round on: exact, or proven bounds
  bounds({ c }, round) {
    const p = round + 1n, k = c.length - 1; if (k < 0) return 1n;
    const front = behind(c.map((m, i) => i === k ? m - 1n : m), p);
    return plusSize(k ? alone(k, front) : plusSize(front, 1n), 1n - p);
  },
  life(state, round) { const n = tree.bounds(state, round); return typeof n === 'bigint' ? n : null; },
  skip({ c, whole }, round, hits) {
    c = c.slice(); whole = whole.slice(); let p = round + 1n; const start = p, end = p + hits, max = bits(end);
    while (p < end) {
      if (!c.length) return { state: null, used: p + 1n - start };
      const k = lowest(c);
      if (k === 0) { const j = c[0] < end - p ? c[0] : end - p; less(c, whole, 0, j); p += j; trim(c); continue; }
      const spare = k === c.length - 1 ? c[k] - 1n : c[k];                 // pieces with something in front of them
      if (k === 1 && spare) {                   // many at once: each one doubles p
        let j = BigInt(bits(end / p) - 1); if (j > spare) j = spare;
        if (j) { less(c, whole, 1, j); p <<= j; trim(c); continue; }
      } else if (spare) {
        const q = growExact(k, 1n, p, max); if (q !== null && q <= end) { less(c, whole, k); p = q; trim(c); continue; }
      }
      step(c, whole, p - 1n); p += 1n;          // the hits run out inside this piece: open it with one literal step
    }
    return { state: pack(c, whole), used: hits };
  },
  /**
   * Capped damage: the tree after winning a fight that took `life` hits, too many to play out exactly. The fight began at
   * round 1 with this state. Find the piece the fight ended in. Smaller pieces are gone and bigger ones untouched.
   * That piece takes `maxHits` real hits, from the round the fight reached it, or from `lateRound` if that is sooner.
   * If the fight ended inside the part that was already cracked, that part takes `maxHits` real hits from round 1.
   * Returns null when the piece can't be determined. Same rule as damage-carryover/capped.py.
   */
  capped({ c, whole }, life, { maxHits, lateRound }) {
    whole = c.map((_, i) => whole[i] ?? 0n); const need = plusSize(life, 2n), left = () => whole.some(x => x);
    let seen = c.map((x, i) => x - whole[i]), part = seen, p = 2n;
    const holds = () => atMost(need, behind(seen, 2n)), late = lateRound + 1n;
    if (part.some(x => x)) {
      const ok = !left() || holds(); if (ok === null) return null;
      if (ok) return { state: tree.skip({ c, whole: trim(whole.slice()) }, 1n, maxHits).state ?? { c: [], whole: [] }, ended: 'crack' };
    }
    for (;;) {
      if (p < late) { const q = behind(part, p); p = atMost(q, late) ? q : late; }
      const k = lowest(whole); whole[k] -= 1n; part = c.map((_, i) => i === k ? 1n : 0n); seen = seen.map((x, i) => x + part[i]);
      const ok = !left() || holds(); if (ok === null) return null; if (!ok) continue;
      const lasts = left() ? growExact(k, 1n, p, bits(p + maxHits) + 1) : tree.life({ c: trim(part.slice()) }, p - 1n);
      const gone = lasts !== null && lasts <= maxHits + (left() ? p : 1n), rest = pack(whole.slice(), whole.slice());
      const state = gone ? rest : tree.skip({ c: trim(part.map((x, i) => x + whole[i])), whole: rest.whole }, p - 1n, maxHits).state;
      return { state, ended: 'piece', power: k };
    }
  },
  // The real shape, from the root up: runs of single-child knots, with a fork (one branch a bare leaf) between runs.
  // The last run ends in the tip, itself a knot. Total knots = runs + 2 per fork + 1 for the tip.
  shape({ c }) {
    const runs = c.slice();
    if (runs.length > 1) runs[runs.length - 1] -= 1n;
    if (!runs.length) runs.push(0n);
    return { runs, forks: runs.length - 1 };
  },
};
