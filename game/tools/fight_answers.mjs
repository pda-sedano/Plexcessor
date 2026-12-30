// Plays random fights with the JavaScript fight engine and saves every answer, for rust/logic/tests/same_as_js.rs.
//   node tools/fight_answers.mjs <fight-engine folder> <output file> [how many] [seed]
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const [dir, out, many = 300, seed0 = 1] = process.argv.slice(2), get = f => import(pathToFileURL(path.resolve(dir, 'engine', f)));
const { rules, createFight, strike, resolve } = await get('fight.js'), { createRun, regrow, finish, fit } = await get('run.js');
const { trophyFor, match } = await get('trophies.js'), { createSession } = await get('session.js'), { atLeast, atMost } = await get('big.js');
let seed = +seed0; const rnd = n => (seed = (seed * 48271) % 2147483647) % n, some = (n, f) => Array.from({ length: n }, f), N = +many;
const both = s => s && typeof s === 'object' && 'lo' in s ? { lo: s.lo, hi: s.hi } : s;        // JavaScript also marks some sizes as sharp
const text = v => JSON.stringify(v, (_, x) => typeof x === 'bigint' ? x + 'n' : x === undefined ? null : x), copy = v => JSON.parse(text(v));
const plain = p => typeof p === 'bigint' ? p : { ...p, base: Number(p.base), times: plain(p.times) };
const beast = big => [
  () => ({ kind: 'stack', n: 1 + rnd(60) }),
  () => ({ kind: 'cell', arms: some(1 + rnd(3), () => 1 + rnd(big ? 12 : 4)), nuclei: rnd(big ? 120 : 6) }),
  () => ({ kind: 'dragon', spikes: some(1 + rnd(big ? 5 : 3), () => rnd(big ? 7 : 3)), n: 1 + rnd(4) }),
][rnd(3)]();
const plant = () => some(1 + rnd(6), () => rnd(rnd(3) ? 4 : 12));
const pressed = (f, r) => ({ fight: copy(r ? r.fight : f), event: r && copy({ winner: r.event.winner, capped: r.event.capped, length: both(r.event.length), at_least: r.event.length === undefined ? undefined : plain(atLeast(r.event.length)), ended: r.event.damage?.ended }) });

// Every kind of fight: some hits, aimed at random, then auto-resolve
const fights = some(N, () => {
  const player = { kind: 'tree', c: plant() }, monster = beast(rnd(3)), first = rnd(2) ? 'player' : 'monster';
  let f = createFight({ player, monster, first }); const hits = [];
  for (let n = rnd(2) * rnd(60); n > 0 && !f.winner; n--) {
    const t = f[f.turn === 'player' ? 'monster' : 'player'], g = t.kind === 'cell' && rnd(2) ? t.state.cells[rnd(t.state.cells.length)] : null, target = g ? g[0] - BigInt(rnd(Number(g[0] - g[1] > 1000n ? 1000n : g[0] - g[1]) + 1)) : null;
    const r = strike(f, target ?? undefined); f = r.fight; const { by, on, round, kind, change } = r.event; hits.push(copy({ target, change: { by, on, round, kind, change } }));
  }
  const mid = copy(f); return { player, monster, first, hits, mid, end: f.winner ? null : pressed(f, resolve(f)) };
});
// Life, proven bounds and skipping, from any round
const lives = some(N, () => {
  const spec = rnd(3) ? beast(rnd(3)) : { kind: 'tree', c: plant() }, R = rules[spec.kind], s = R.create(spec), round = BigInt(1 + rnd(rnd(2) ? 5 : 900));
  const b = R.bounds ? R.bounds(s, round) : R.life(s, round), hits = BigInt(rnd(1e9)) ** BigInt(rnd(12)) / BigInt(1 + rnd(1e6)), k = R.skip(s, round, hits);
  return copy({ spec, round, life: R.life(s, round), bounds: both(b), hits, state: k.state, used: k.used });
});
// Which of two monsters lasts longer, proven or not, and what each is worth
const prizes = some(N, () => {
  const spec = beast(rnd(2)), monster = { kind: spec.kind, state: rules[spec.kind].create(spec) }, other = beast(1), R = rules[other.kind], s = R.create(other), size = m => (rules[m.kind].bounds ?? rules[m.kind].life)(m.state, 1n);
  return copy({ spec, other, less: atMost(size(monster), size({ kind: other.kind, state: s })), trophy: trophyFor(monster), match: monster.kind === 'stack' ? 'skip' : match(monster) });
});
// Whole runs with carried damage, grafts and a pot
const runs = some(Math.ceil(N / 10), () => {
  const power = 2 + rnd(6), pot = [...Array(power).fill(0), 1 + rnd(5)], c = some(power, () => rnd(4)); let run = createRun(c, pot); const steps = [];
  for (let i = 0; i < 10; i++) {
    const monster = beast(0), first = rnd(2) ? 'player' : 'monster', heal = !run.now || rnd(6) === 0; if (heal) run = regrow(run);
    const r = resolve(createFight({ player: { kind: 'tree', state: run.now }, monster, first })); if (!r) throw Error('undecided'); const x = finish(run, r.fight); run = x.run;
    steps.push(copy({ monster, first, heal, home: x.trophy ? { trophy: x.trophy, added: x.added, cut: x.cut, healed: x.healed } : null, run }));
  }
  return { c, pot, steps };
});
const fits = some(N, () => { const c = some(6, () => rnd(5)), t = some(1 + rnd(7), () => rnd(4)), pot = [...Array(1 + rnd(6)).fill(0), 1 + rnd(4)]; return copy({ c, t, pot, got: fit(c.map(BigInt), t.map(BigInt), pot.map(BigInt)) }); });
// The three modes, driven by a clock
const sessions = some(Math.ceil(N / 5), () => {
  const setup = { player: { kind: 'tree', c: plant() }, monster: beast(0), first: rnd(2) ? 'player' : 'monster' }, s = createSession(setup), did = []; let told = [];
  s.on(e => { if (e.type !== 'mode') told.push(e.type === 'hit' ? e.by : e.type); });
  for (let i = 0; i < 40; i++) {
    const act = ['tick', 'tick', 'tick', 'strike', 'strike', 'auto', 'manual', 'speed', 'resolve'][rnd(i > 30 ? 9 : 8)], x = act === 'tick' ? rnd(900) : act === 'speed' ? 1 + rnd(200) : 0; told = [];
    if (act === 'tick') s.tick(x); else if (act === 'strike') s.strike(); else if (act === 'speed') s.setSpeed(x); else if (act === 'resolve') s.resolve(); else s.setMode(act);
    did.push([act, x, told]);
  }
  return { setup, did, fight: copy(s.fight) };
});
fs.writeFileSync(out, text({ fights, lives, prizes, runs, fits, sessions }));
console.log(`${fights.length} fights, ${fights.filter(f => f.end?.event?.capped).length} capped, ${fights.filter(f => f.end && !f.end.event).length} undecided, ${lives.filter(l => !l.life).length} of ${N} lives too long to write, ${runs.length} runs`);
