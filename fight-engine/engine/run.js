// The player's tree between fights: damage that carries over, trophies grafted on, and the pot that limits its size.
// Pure functions on plain data, like fight.js.
//
// A run is { healthy, now, pot }: healthy is the whole tree with every graft, now is what is left of it (null once it has
// died), pot is the limit: the healthy tree must stay below that ordinal. Trees are states of the tree rule.
import { rules } from './fight.js';
import { atMost } from './big.js';
import { trophyFor, sum, compare } from './trophies.js';
const { tree } = rules, fresh = c => tree.create({ c });

export function createRun(c, pot) {
  const healthy = fresh(c); pot = pot.map(BigInt);
  if (compare(healthy.c, pot) >= 0) throw Error('That tree is too big for the pot.');
  return { healthy, now: healthy, pot };
}
export const regrow = run => ({ ...run, now: run.healthy });
export function repot(run, pot) {
  pot = pot.map(BigInt); if (compare(run.healthy.c, pot) >= 0) throw Error('The tree is too big for that pot.');
  return { ...run, pot };
}

// The part of a trophy that fits. A piece that would reach the pot's limit is cut down one power at a time until it fits.
export function fit(c, trophy, pot) {
  const out = trophy.map(() => 0n); let carry = 0n;
  for (let k = trophy.length - 1; k >= 0; k--) {
    const want = trophy[k] + carry; let lo = 0n, hi = want;                    // the most w^k pieces that fit, by bisection
    const ok = j => { out[k] = j; return compare(sum(c, out), pot) < 0; };
    while (lo < hi) { const mid = (lo + hi + 1n) / 2n; if (ok(mid)) lo = mid; else hi = mid - 1n; }
    out[k] = lo; carry = want - lo;
  }
  while (out.length && !out.at(-1)) out.pop();
  return out;
}

// Add pieces to a damaged tree. They count as untouched unless they are smaller than the biggest cracked piece, because
// the cracked part must stay at the small end.
function attach({ c, whole }, piece) {
  let lead = 0; c.forEach((x, i) => { if (x > (whole[i] ?? 0n)) lead = i; });
  const next = sum(whole, piece.map((x, i) => i && i >= lead ? x : 0n)); while (next.length && !next.at(-1)) next.pop();
  return { c: sum(c, piece), whole: next };
}

/**
 * Graft a trophy. Returns { run, added, cut, healed }: added is what went on, cut says that the pot shrank the trophy.
 * Rounds restart at 1 each fight, so in rare cases a damaged tree plus a graft would outlast the healthy tree plus the same
 * graft. Damage must never pay, so then (or if it can't be ruled out) the graft simply heals the tree: healed is true.
 */
export function graft(run, trophy) {
  const added = fit(run.healthy.c, trophy, run.pot), healthy = fresh(sum(run.healthy.c, added));
  let now = attach(run.now, added), healed = false;
  if (compare(now.c, healthy.c) === 0) now = healthy;
  else if (atMost(tree.bounds(now, 1n), tree.bounds(healthy, 1n)) !== true) { now = healthy; healed = true; }
  return { run: { ...run, healthy, now }, added, cut: compare(added, trophy) < 0, healed };
}

/** Bring a finished fight home. The player must have fought with run.now. Returns { run, trophy, added, cut, healed }. */
export function finish(run, fight) {
  if (!fight.winner) throw Error('The fight is not over.');
  if (fight.winner !== 'player') return { run: { ...run, now: null }, trophy: null };
  const home = { ...run, now: fight.player.state }, trophy = trophyFor({ kind: fight.monster.kind, state: fight.start.monster });
  return trophy ? { trophy, ...graft(home, trophy) } : { run: home, trophy };
}
