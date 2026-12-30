// Stages 1 and 2, protozoa. A cell with b arms and k nuclei splits, when hit, into b cells with k-1 nuclei.
// A cell with no nuclei dies when hit. One cell is hit at a time.
// Starting from e nuclei, exactly b^e cells with no nuclei appear.
//
// Nested: arms may list several layers, outermost first. Only the innermost layer can be hit. When all its cells are dead,
// the next layer out wakes up as one cell, whose nuclei are the empty cells that died inside it.
// So { arms: [10, 10], nuclei: 100 } is Googolplex. The monster is dead when the outermost layer has no cells left.
//
// State: { arms, cells, freed, outer }
//   cells  [[hi, lo, count], ...] from most nuclei to fewest: count living cells at EACH number of nuclei from lo to hi
//   freed  empty cells of this layer that have died;  outer  arms of the sleeping layers, nearest first
import { MAXBITS, bits, plusSize, powSize } from '../big.js';
const big = BigInt, max = big(MAXBITS);
const total = (b, k) => b === 1n ? k + 1n : (b ** (k + 1n) - 1n) / (b - 1n);     // hits to clear one cell with k nuclei

// Add to the number of cells with exactly k nuclei.
function change(cells, k, by) {
  const out = []; let done = false;
  const put = (hi, lo, n) => {
    if (hi < lo || !n) return;
    const last = out.at(-1); if (last && last[2] === n && last[1] === hi + 1n) last[1] = lo; else out.push([hi, lo, n]);
  };
  for (const [hi, lo, n] of cells) {
    if (!done && k > hi) { put(k, k, by); done = true; }
    if (k <= hi && k >= lo) { put(hi, k + 1n, n); put(k, k, n + by); put(k - 1n, lo, n); done = true; } else put(hi, lo, n);
  }
  if (!done) put(k, k, by);
  return out;
}
const wake = (arms, nuclei, outer) => ({ arms, cells: [[nuclei, nuclei, 1n]], freed: 0n, outer });
// What a layer turns into when it may have run out of cells
const settle = s => s.cells.length ? s : s.outer.length ? wake(s.outer[0], s.freed, s.outer.slice(1)) : null;

// One layer: exact hits and the number of empty cells it will have freed, or null if too big to write
function layer({ arms: b, cells, freed }) {
  let hits = 0n;
  for (const [hi, lo, n] of cells) {
    if (b === 1n) { if (hi !== lo) return null; hits += n * (hi + 1n); freed += n; continue; }
    if (hi * big(bits(b)) > max) return null;
    const sum = (b ** (hi + 1n) - b ** lo) / (b - 1n);                         // b^lo + ... + b^hi
    freed += n * sum; hits += n * (b * sum - (hi - lo + 1n)) / (b - 1n);
  }
  return { hits, freed };
}
export const cell = {
  kind: 'cell',
  create({ arms, nuclei }) {
    arms = [arms].flat().map(big); nuclei = big(nuclei);
    if (!arms.length || arms.some(b => b < 1n) || nuclei < 0n) throw Error('Every layer needs at least one arm, and nuclei can\'t be negative.');
    return wake(arms.at(-1), nuclei, arms.slice(0, -1).reverse());
  },
  // What the attacker may aim at: ranges [most, fewest] of nuclei. The order never changes the total number of hits.
  targets: ({ cells }) => cells.map(([hi, lo]) => [hi, lo]),
  hit(s, _round, target = s.cells.at(-1)[1]) {
    const k = big(target);
    if (!s.cells.some(([hi, lo]) => k <= hi && k >= lo)) throw Error(`There is no cell with ${k} nuclei.`);
    let cells = change(s.cells, k, -1n);
    if (k > 0n) return { state: { ...s, cells: change(cells, k - 1n, s.arms) }, change: { type: 'split', nuclei: k, into: s.arms } };
    const state = settle({ ...s, cells, freed: s.freed + 1n });
    return { state, change: { type: 'pop', ...(state && !cells.length && { woke: { arms: state.arms, nuclei: state.cells[0][0] } }) } };
  },
  life(s) {
    let hits = 0n;
    for (; s; s = settle({ ...s, cells: [] })) {
      const r = layer(s); if (!r) return null;
      hits += r.hits; s = { ...s, freed: r.freed };
    }
    return hits;
  },
  bounds(s) {
    let sum = 0n;
    for (; s;) {
      const r = layer(s), [hi, lo, n] = s.cells[0]; let freed;
      if (r) { sum = plusSize(sum, r.hits); freed = r.freed; }
      else {
        if (s.cells.length > 1 || hi !== lo || n !== 1n || s.freed) return null;         // only a layer nobody has hit yet
        freed = powSize(s.arms, hi); sum = plusSize(sum, plusSize(powSize(s.arms, hi, s.arms, s.arms - 1n), -1n));
      }
      if (typeof freed !== 'bigint') {        // the layers further out, whose nuclei can only be bounded
        for (const b of s.outer) {
          if (b === 1n) { sum = plusSize(sum, plusSize(freed, 1n)); freed = 1n; continue; }
          sum = plusSize(sum, plusSize(powSize(b, freed, b, b - 1n), -1n)); freed = powSize(b, freed);
        }
        return sum;
      }
      s = settle({ ...s, cells: [], freed });
    }
    return sum;
  },
  skip(s, _round, hits) {                       // same as `hits` hits that always aim at the cell with fewest nuclei
    let left = hits;
    while (left > 0n && s) {
      const r = layer(s);
      if (r && r.hits <= left) { left -= r.hits; s = settle({ ...s, cells: [], freed: r.freed }); continue; }
      let { cells, freed, arms: b } = s;
      while (left > 0n) {
        const [, k, n] = cells.at(-1), reach = big(bits(left));               // one cell above `reach` nuclei outlasts `left`
        if (b === 1n) { cells = [[k - left, k - left, 1n]]; left = 0n; break; }
        const one = k <= reach ? total(b, k) : null;
        if (one !== null && one <= left) {
          const whole = left / one < n ? left / one : n;
          cells = change(cells, k, -whole); left -= whole * one; freed += whole * b ** k; continue;
        }
        let down = k > reach + 1n ? k - reach : 1n; if (down > left) down = left;            // split the newest cell again and again
        cells = change(cells, k, -1n);
        if (down > 1n) cells = change([...cells, [k - 1n, k - down + 1n, b - 1n]], k - down, b);
        else cells = change(cells, k - 1n, b);
        left -= down;
      }
      s = { ...s, cells, freed };
    }
    return { state: s, used: hits - left };
  },
};
