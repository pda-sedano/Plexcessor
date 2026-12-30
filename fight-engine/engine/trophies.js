// What a beaten monster is worth. A trophy is a reward the game chooses, not the monster's true ordinal: every monster
// so far is finite. Change this table to change the rewards.
//
// Tree pieces are written as coefficients, smallest power first: [2n, 0n, 1n] is w^2 + 2.
//   piece(state)  the full trophy, from the monster as it was at the start of the fight
//   reach         stops cheap monsters from paying out big trophies. The monster's match is the first w^k*j that beats it,
//                 with k as small as possible and j at most MATCH_PIECES. With reach 0 a trophy is never bigger than the
//                 match, with reach r never bigger than w^(k+r). null means no limit.
import { rules } from './fight.js';
import { atMost } from './big.js';
import { ADD } from './rules/dragon.js';
export const MATCH_PIECES = 3n;
const at = (k, n = 1n) => [...Array(k).fill(0n), n];

export const TROPHIES = {
  // n heads give n plain knots
  stack: { piece: ({ n }) => [n], reach: null },
  // n layers of paramecium give w^2*n
  cell: { piece: ({ outer }) => at(2, BigInt(outer.length + 1)), reach: 0 },
  // each segment with k spikes gives w^(k+1), so a multiplication segment (no spikes) gives w
  dragon: { piece: ({ segs }) => segs.reduce((c, [k, m]) => k === ADD ? c : sum(c, at(k + 1, m)), []), reach: 1 },
};

export const sum = (a, b) => (a.length < b.length ? b : a).map((_, i) => (a[i] ?? 0n) + (b[i] ?? 0n));      // adds piece by piece
export function compare(a, b) {                 // -1, 0 or 1: which ordinal is bigger
  for (let i = Math.max(a.length, b.length) - 1; i >= 0; i--) { const x = a[i] ?? 0n, y = b[i] ?? 0n; if (x !== y) return x < y ? -1 : 1; }
  return 0;
}
/** The match described above, as { power, pieces }, or null if nothing up to w^40 provably wins. */
export function match({ kind, state }) {
  const life = rules[kind].bounds(state, 1n); if (life === null) return null;
  for (let k = 0; k <= 40; k++) for (let j = 1n; j <= MATCH_PIECES; j++)
    if (atMost(life, rules.tree.bounds({ c: at(k, j) }, 1n))) return { power: k, pieces: j };
  return null;
}
/** The trophy for beating this monster (as it was at the start), or null if it has none. */
export function trophyFor(monster) {
  const row = TROPHIES[monster.kind]; if (!row) return null;
  const full = row.piece(monster.state); if (row.reach === null) return full;
  const m = match(monster); if (!m) return full;
  const most = row.reach ? at(m.power + row.reach) : at(m.power, m.pieces);
  return compare(full, most) > 0 ? most : full;
}
