// The three ways to run a fight. A session holds the current fight, decides when the next strike happens, and tells
// listeners what happened. It has no clock: whoever owns the screen calls tick(ms). To let an animation finish, don't tick.
import { createFight, strike, resolve, targets } from './fight.js';

export const MODES = ['manual', 'auto'];        // auto-resolve is not a mode you stay in: it is resolve(), allowed any time

export function createSession(setup, { mode = 'manual', turnsPerSecond = 4, replyDelay = 500, maxPerTick = 5000, limits } = {}) {
  let fight = createFight(setup), wait = 0;
  const listeners = new Set();
  const tell = event => { for (const f of listeners) f(event, fight); };
  const play = target => { const r = strike(fight, target); fight = r.fight; tell(r.event); if (fight.winner) tell({ type: 'over', winner: fight.winner }); };
  const check = m => { if (!MODES.includes(m)) throw Error(`Unknown mode: ${m}`); return m; };
  check(mode);
  return {
    get fight() { return fight; },
    get mode() { return mode; },
    get canStrike() { return mode === 'manual' && !fight.winner && fight.turn === 'player'; },
    get targets() { return targets(fight); },
    /** Carry on from a saved fight. */
    restore(saved) { fight = saved; wait = 0; tell({ type: 'restored' }); },
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    setMode(m) { mode = check(m); wait = 0; tell({ type: 'mode', mode }); },
    setSpeed(n) { if (!(n > 0)) throw Error('Speed must be above 0.'); turnsPerSecond = n; },
    /** The player's click. Ignored (returns false) unless it is manual mode and the player's turn. */
    strike(target) { if (!this.canStrike) return false; wait = 0; play(target); return true; },
    /** Time passes: the monster answers in manual mode, both sides fight in auto-turn. */
    tick(ms) {
      if (fight.winner || this.canStrike) return;
      wait += ms;
      if (mode === 'manual') { if (wait >= replyDelay) { wait = 0; play(); } return; }
      const gap = 1000 / turnsPerSecond;
      for (let i = 0; wait >= gap && !fight.winner && mode === 'auto'; i++) {
        if (i === maxPerTick) { wait = 0; break; }          // fall behind the clock, never skip a turn
        wait -= gap; play();
      }
    },
    /** Auto-resolve. Returns false, changing nothing, if the result can't be proven. */
    resolve() {
      if (fight.winner) return false;
      const r = resolve(fight, limits); if (!r) return false;
      fight = r.fight; tell(r.event); tell({ type: 'over', winner: fight.winner }); return true;
    },
  };
}
