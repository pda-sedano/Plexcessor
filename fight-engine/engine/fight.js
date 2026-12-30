// The fight itself: whose turn it is, what a hit does, who has won. Pure functions on plain data.
// Nothing here knows about time, animation, clicks or the page. A fight is never changed; every function returns a new one.
//
// A rule (engine/rules/) describes one kind of fighter:
//   create(spec)               -> state
//   hit(state, round, target)  -> { state, change }   one literal hit; state is null when it dies
//   life(state, round)         -> exact number of hits it can still take, or null if that can't be written down
//   bounds(state, round)       -> the same, or proven bounds on it when it can't be written down (see big.js)
//   skip(state, round, hits)   -> { state, used }     exactly the same as that many hits, but instant
//   targets(state)             -> optional list of things the attacker may aim at
//   capped(state, life, limits)-> optional, for the player: the state after winning a fight too long to play out exactly
// All counts are BigInt, so every number is exact.
import { stack } from './rules/stack.js';
import { cell } from './rules/cell.js';
import { dragon } from './rules/dragon.js';
import { tree } from './rules/tree.js';
import { atMost, plusSize } from './big.js';

export const rules = { stack, cell, dragon, tree };
// Fights where the winner takes more than maxHits hits use capped damage. Both numbers can be tuned.
export const LIMITS = { maxHits: 10n ** 150n, lateRound: 500n };
/** The state of a monster that won a fight too long to follow: alive, but nobody can say what it looks like. */
export const UNKNOWN = 'unknown';
export const other = side => side === 'player' ? 'monster' : 'player';
const ruleOf = fighter => {
  const r = rules[fighter.kind]; if (!r) throw Error(`Unknown kind of fighter: ${fighter.kind}`);
  return r;
};
// { kind, ...spec } makes a fresh fighter; { kind, state } continues with one that is already damaged.
const enter = ({ kind, state, ...spec }) => ({ kind, state: state ?? ruleOf({ kind }).create(spec), hits: 0n });

/** @param {{player: object, monster: object, first?: 'player'|'monster'}} setup */
export function createFight({ player, monster, first = 'player' }) {
  if (first !== 'player' && first !== 'monster') throw Error('first must be player or monster');
  // round starts at 1 and goes up once both sides have struck. hits = hits taken so far.
  // start keeps both opening states, so that a capped result never depends on when auto-resolve was pressed.
  player = enter(player); monster = enter(monster);
  return { player, monster, first, turn: first, round: 1n, winner: null, start: { player: player.state, monster: monster.state } };
}

export function targets(fight) {                // what the side to move can aim at, or null if there is no choice
  if (fight.winner) return null;
  const t = fight[other(fight.turn)];
  return ruleOf(t).targets?.(t.state) ?? null;
}

/** The side whose turn it is hits the other once. Returns { fight, event }. */
export function strike(fight, target) {
  if (fight.winner) throw Error('The fight is over.');
  const by = fight.turn, on = other(by), was = fight[on];
  const { state, change } = ruleOf(was).hit(was.state, fight.round, target);
  const next = { ...fight, [on]: { ...was, state, hits: was.hits + 1n } };
  if (state === null) next.winner = by;
  else { next.turn = on; if (by !== fight.first) next.round += 1n; }
  return { fight: next, event: { type: 'hit', by, on, round: fight.round, kind: was.kind, change, before: was.state, after: state } };
}

/**
 * Jump to the end, from any point in a fight.
 * If the winner takes at most limits.maxHits hits, the result is exactly what playing every turn (with default targets) gives.
 * Otherwise the winner is still proven, and a winning player gets capped damage: event.capped is true, numbers of hits and
 * rounds that can't be written down are null, and event.length holds proven bounds on the loser's hits.
 * Returns { fight, event }, or null when the winner or the damage can't be proven. It never guesses.
 */
export function resolve(fight, limits = LIMITS) {
  if (fight.winner) throw Error('The fight is over.');
  const a = fight.turn, b = other(a), A = fight[a], B = fight[b];
  // Rounds in which each side takes its next hit.
  const roundB = fight.round, roundA = b === fight.first ? fight.round + 1n : fight.round;
  const LB = ruleOf(B).life(B.state, roundB), LA = ruleOf(A).life(A.state, roundA);
  if (LA === null && LB === null) return resolveLong(fight, null, limits);
  // a moves next, so a wins if b dies on a's Lth strike while a survives the L-1 strikes in between.
  const winner = LB !== null && (LA === null || LB <= LA) ? a : b;
  const usedB = winner === a ? LB : LA, usedA = winner === a ? LB - 1n : LA;
  const W = fight[winner], took = W.hits + (winner === a ? usedA : usedB);
  if (took > limits.maxHits) return resolveLong(fight, winner, limits);
  const { state } = ruleOf(W).skip(W.state, winner === a ? roundA : roundB, winner === a ? usedA : usedB);
  if (!state) throw Error('Both sides died: a rule is wrong.');
  const next = {
    ...fight, turn: winner, winner,
    [a]: { ...A, state: winner === a ? state : null, hits: A.hits + usedA },
    [b]: { ...B, state: winner === b ? state : null, hits: B.hits + usedB },
  };
  next.round = next[other(winner)].hits;        // the loser is hit once in every round, the last one included
  return { fight: next, event: { type: 'resolved', from: fight, winner, capped: false } };
}
function resolveLong(fight, winner, limits) {
  const { player, monster, start, first } = fight, P = ruleOf(player), M = ruleOf(monster);
  const mine = P.bounds(start.player, 1n), its = M.bounds(start.monster, 1n); if (mine === null || its === null) return null;
  if (!winner) {
    const win = atMost(first === 'player' ? its : plusSize(its, 1n), mine); if (win === null) return null;
    winner = win ? 'player' : 'monster';
  }
  const loser = other(winner), length = winner === 'player' ? its : mine, exact = typeof length === 'bigint' ? length : null;
  const took = exact === null ? null : winner === first ? exact - 1n : exact;
  let damage = null;
  if (winner === 'player') { damage = P.capped?.(start.player, its, limits); if (!damage) return null; }
  return {
    fight: {
      ...fight, turn: winner, winner, round: exact,
      [winner]: { ...fight[winner], state: damage ? damage.state : UNKNOWN, hits: took },
      [loser]: { ...fight[loser], state: null, hits: exact },
    },
    event: { type: 'resolved', from: fight, winner, capped: winner === 'player', length, damage },
  };
}

// Saving. BigInts become strings such as "12n".
export const save = fight => JSON.stringify(fight, (_, v) => typeof v === 'bigint' ? v + 'n' : v);
export const load = text => JSON.parse(text, (_, v) => typeof v === 'string' && /^-?\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v);
