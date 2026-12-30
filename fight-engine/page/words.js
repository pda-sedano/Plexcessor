// Turning exact state into text. Nothing here rounds: long numbers are cut off and marked with an ellipsis.
import { UNKNOWN } from '../engine/fight.js';
import { atLeast } from '../engine/big.js';
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', sup = n => String(n).replace(/\d/g, d => SUP[d]);
export const num = n => {
  const s = String(n);
  return s.length <= 15 ? s.replace(/\B(?=(\d{3})+$)/g, ',') : /^10+$/.test(s) ? `10${sup(s.length - 1)}` : `${s[0]}.${s.slice(1, 5)}… × 10${sup(s.length - 1)}`;
};
export const count = (n, one, many = one + 's') => `${num(n)} ${BigInt(n) === 1n ? one : many}`;
// A size too big for digits, as a proven lower bound: 10^(...) or 3↑↑(...)
const tower = b => typeof b === 'bigint' ? num(b) : b.arrows === 1 ? `${b.base}^(${tower(b.times)})` : `${b.base} ${b.arrows < 5 ? '↑'.repeat(b.arrows) : '↑' + sup(b.arrows)} ${typeof b.times === 'bigint' ? num(b.times) : `(${tower(b.times)})`}`;
export const size = s => typeof s === 'bigint' ? num(s) : 'at least ' + tower(atLeast(s));
export const ordinal = ({ c }) => c.map((x, i) => x && (i ? 'ω' + (i > 1 ? sup(i) : '') + (x > 1n ? '·' + num(x) : '') : num(x))).filter(Boolean).reverse().join(' + ') || '0';
const list = (all, max, more) => all.length > max ? [...all.slice(0, max), more(all.length - max)] : all;
const cells = ({ cells: c, outer }) => {
  const groups = c.map(([hi, lo, n]) => hi === lo ? `${count(n, 'cell')} with ${count(hi, 'nucleus', 'nuclei')}` : `${count(n, 'cell')} at each number of nuclei from ${num(lo)} to ${num(hi)}`);
  return list(groups, 5, n => `${n} more groups`).join(', ') + (outer.length ? `. ${count(outer.length, 'layer')} still to come, with ${outer.map(num).join(', then ')} flagella` : '');
};
const segment = k => k < 0 ? 'addition segment' : k === 0 ? 'multiplication segment' : `segment with ${count(k, 'spike')}`;
const group = ([k, m]) => m === 1n ? `1 ${segment(k)}` : `${num(m)} ${segment(k).replace('segment', 'segments')}`;
const dragon = ({ n, segs }) => `n = ${num(n)}. ` + list(segs.map(group), 5, n => `${n} more groups`).join(', ');
export const about = (kind, s) => !s ? 'Dead' : s === UNKNOWN ? 'Still alive, but the fight was too long to know what is left of it'
  : kind === 'tree' ? ordinal(s) + (s.c.length ? '' : ' (a bare leaf, one hit left)') : kind === 'stack' ? count(s.n, 'head') : kind === 'dragon' ? dragon(s) : cells(s);
export function change(e) {
  const c = e.change;
  switch (c.type) {
    case 'drop': return 'You knock off a head.';
    case 'pop': return 'You pop a cell with no nuclei.' + (c.woke ? ` That was the last one in its layer. The next layer wakes up: ${count(c.woke.arms, 'flagellum', 'flagella')}, and ${count(c.woke.nuclei, 'nucleus', 'nuclei')} from the cells that died inside it.` : '');
    case 'split': return `You slash a cell with ${count(c.nuclei, 'nucleus', 'nuclei')}. It splits into ${num(c.into)}, each with ${num(c.nuclei - 1n)}.`;
    case 'spikes': return `You slash a ${segment(c.spikes)}. It becomes ${group([c.spikes - 1, c.into])}, and n goes back to 1.`;
    case 'multiply': return `You slash a multiplication segment. It becomes ${group([-1, c.into])}, and n goes back to 0.`;
    case 'add': return `An addition segment drops off, and n goes up to ${num(c.n)}.`;
    case 'knot': return 'The monster bites off one knot.';
    case 'sprout': return `The monster breaks a fork, and in round ${num(e.round)} your tree grows back ${ordinal({ c: c.grew })} in its place.`;
    case 'last': return 'The monster eats your last leaf.';
  }
}
export function ending(fight, resolved) {       // resolved: the auto-resolve event, if that is how it ended
  const { player, monster } = fight, win = fight.winner === 'player', head = win ? 'You win! ' : 'You lose. ';
  if (!resolved?.length) return head + `The monster took ${count(monster.hits, 'hit')} and you took ${num(player.hits)}.`;
  const long = `${win ? 'The monster' : 'Your tree'} took ${size(resolved.length)} hits to kill`;
  return head + long + (resolved.capped ? ', too many to play out, so your damage was capped.' : '.');
}
// What came home from a won fight: result is what finish() returned, left the tree straight after the fight
export function spoils({ run, trophy, added, cut, healed }, left) {
  if (!trophy) return '';
  const got = !added.length ? `The trophy, ${ordinal({ c: trophy })}, doesn't fit in your pot at all.`
    : cut ? `The trophy is ${ordinal({ c: trophy })}, but only ${ordinal({ c: added })} fits in your pot.` : `You graft on a trophy of ${ordinal({ c: added })}.`;
  return ` You were left with ${ordinal(left)}. ${got}` + (healed ? ' Grafting it healed your tree completely.' : '');
}
