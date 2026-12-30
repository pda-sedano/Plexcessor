import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { rules, createFight, strike, resolve, save, load, targets } from '../engine/fight.js';
import { atMost, grow, growExact, dragonSize, powSize, atLeast, num } from '../engine/big.js';
import { createSession } from '../engine/session.js';
const P = createRequire(import.meta.url)('../../plexydra-sim/engine.js');     // the simulator's real tree rule
const { tree, cell, stack, dragon } = rules;
let seed = 7; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;

// Build the actual tree from the shape a view would draw.
const build = s => { const { runs } = tree.shape(s); let t = P.LEAF; for (let i = runs.length - 1; i >= 0; i--) { if (i < runs.length - 1) t = P.make([t, P.LEAF]); for (let j = 0n; j < runs[i]; j++) t = P.make([t]); } return t; };
const ordinal = s => s.c.map((x, i) => [i ? [[[], i]] : [], Number(x)]).filter(t => t[1]).reverse();

test('one hit on the tree is one step of the repaired Plexydra rule, and shape() is the real tree', () => {
  let n = 0, ended = 0;
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let c = 0; c < 3; c++) for (let d = 0; d < 2; d++) for (const start of [1, 2, 5]) {
    let s = tree.create({ c: [a, b, c, d] }), t = build(s);
    for (let r = start; r < start + 60; r++) {
      assert.deepEqual(P.cnf(t), ordinal(s)); n++;
      s = tree.hit(s, BigInt(r)).state; t = P.step(t, r);
      assert.equal(s === null, t === null); if (!s) { ended++; break; }
      if (s.c.some(x => x > 3000n)) break;
      assert.equal(build(s), t);
    }
  }
  console.log(`tree: ${n} positions, ${ended} games to the end`);
});

const specs = () => {
  const out = [];
  for (let a = 0; a < 4; a++) for (let b = 0; b < 5; b++) for (let c = 0; c < 3; c++) for (let d = 0; d < 2; d++) out.push([tree, tree.create({ c: [a, b, c, d] })]);
  for (let b = 1; b < 5; b++) for (let e = 0; e < 5; e++) out.push([cell, cell.create({ arms: b, nuclei: e })]);
  for (const arms of [[2, 2], [3, 2], [1, 3], [3, 1], [2, 1, 2], [2, 2, 2], [2, 3, 1], [1, 1]]) for (let e = 0; e < 4; e++) out.push([cell, cell.create({ arms, nuclei: e })]);
  for (const spikes of [[0], [1], [2], [3], [5], [0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [0, 2], [2, 1], [1, 2], [1, 1, 1], [0, 0, 0], [2, 2], [0, 0, 1], [4, 1, 0], [2, 2, 2], [1, 3, 1]]) for (const n of [1, 3]) out.push([dragon, dragon.create({ spikes, n })]);
  for (let n = 1; n < 9; n++) out.push([stack, stack.create({ n })]);
  return out;
};
test('skip equals that many single hits, and life is exact', () => {
  let n = 0;
  for (const [R, s0] of specs()) for (const r0 of [1n, 2n, 6n]) {
    let s = s0, h = 0n;
    for (; s && h < 1500n; h++) {
      if (h < 40n || rnd(20) === 0) { const k = R.skip(s0, r0, h); assert.deepEqual(k, { state: s, used: h }); n++; }
      s = R.hit(s, r0 + h).state;
    }
    if (!s) { assert.equal(R.life(s0, r0), h); assert.deepEqual(R.skip(s0, r0, h + 5n), { state: null, used: h }); }
    else {
      const L = R.life(s0, r0); assert.ok(L === null || L > h);
      const far = R.skip(s0, r0, 10n ** 40n + 3n), near = R.skip(s0, r0, 10n ** 40n);              // far away: one hit at a time from there
      if (far.state) { let t = near.state; for (let i = 0n; i < 3n; i++) t = R.hit(t, r0 + 10n ** 40n + i).state; assert.deepEqual(far.state, t); }
    }
  }
  console.log(`skip: ${n} positions`);
});
test('skipping far in two jumps equals one jump', () => {
  for (let i = 0; i < 3000; i++) {
    const s = tree.create({ c: [rnd(5), rnd(9), rnd(5), rnd(3)] }), a = BigInt(rnd(1e9)) ** BigInt(1 + rnd(9)), b = BigInt(rnd(1e9)) ** BigInt(1 + rnd(9));
    const one = tree.skip(s, 1n, a + b), x = tree.skip(s, 1n, a);
    if (!x.state) { assert.deepEqual(one, x); continue; }
    const y = tree.skip(x.state, 1n + a, b); assert.deepEqual(one, { state: y.state, used: y.used + a });
  }
});
test('protozoa: b^e empty cells in all, whichever cell is hit', () => {
  for (let b = 1; b < 5; b++) for (let e = 0; e < 5; e++) {
    let s = cell.create({ arms: b, nuclei: e }), pops = 0, hits = 0n; const L = cell.life(s);
    while (s) { const t = cell.targets(s), [hi, lo] = t[rnd(t.length)], r = cell.hit(s, 1n, lo + BigInt(rnd(Number(hi - lo) + 1))); if (r.change.type === 'pop') pops++; hits++; s = r.state; }
    assert.equal(pops, b ** e); assert.equal(hits, L);
  }
});

const playOut = f => { while (!f.winner) f = strike(f).fight; return f; };
test('auto-resolve equals playing every turn, from any point, whoever goes first', () => {
  let n = 0, wins = 0, close = 0;
  for (let i = 0; i < 6000; i++) {
    const monster = [{ kind: 'stack', n: 1 + rnd(40) }, { kind: 'cell', arms: 1 + rnd(4), nuclei: rnd(5) }, { kind: 'cell', arms: [1 + rnd(3), 1 + rnd(2)], nuclei: rnd(4) }, { kind: 'dragon', spikes: Array.from({ length: 1 + rnd(3) }, () => rnd(3)) }][rnd(4)];
    let f = createFight({ player: { kind: 'tree', c: [rnd(8), rnd(5), rnd(4)] }, monster, first: rnd(2) ? 'player' : 'monster' });
    for (let k = rnd(12); k > 0 && !f.winner; k--) f = strike(f).fight;
    if (f.winner) continue;
    if ((rules[f.monster.kind].life(f.monster.state) ?? 9001n) > 9000n && f.player.state.c.length > 2) continue;
    const end = playOut(f); assert.deepEqual(resolve(f).fight, end); n++; if (end.winner === 'player') wins++;
  }
  console.log(`resolve: ${n} fights, player won ${wins}`);
});
test('ties go to whoever struck first', () => {
  for (const first of ['player', 'monster']) {
    const f = createFight({ player: { kind: 'tree', c: [4] }, monster: { kind: 'stack', n: 5 }, first });   // both take 5 hits
    assert.equal(playOut(f).winner, first); assert.equal(resolve(f).fight.winner, first);
  }
});
test('known answers from the earlier maths', () => {
  const life = (...c) => tree.life(tree.create({ c }), 1n);
  assert.deepEqual([life(0, 1), life(0, 0, 1), life(0, 0, 2)], [4n, 32n, 8192n]);
  const googol = { kind: 'cell', arms: 10, nuclei: 100 }, L = (10n ** 101n - 1n) / 9n;
  assert.equal(cell.life(cell.create(googol)), L);
  assert.equal(resolve(createFight({ player: { kind: 'tree', c: [0, 0, 2] }, monster: googol })).fight.winner, 'monster');
  const w = resolve(createFight({ player: { kind: 'tree', c: [0, 0, 3] }, monster: googol })).fight;
  assert.equal(w.winner, 'player'); assert.equal(w.monster.hits, L); assert.equal(w.player.hits, L - 1n);
  assert.equal(w.player.state.c[1], 1728n); assert.equal(w.player.state.c.length, 2); assert.equal(String(w.player.state.c[0]).slice(0, 3), '638'); assert.equal(String(w.player.state.c[0]).length, 100);
});
const REF = JSON.parse(readFileSync(process.env.REF ?? new URL('reference.json', import.meta.url), 'utf8'));
const beast = (a, e) => e === null ? { kind: 'dragon', spikes: a } : { kind: 'cell', arms: a, nuclei: e };
test('who wins: same answers as the Python referee, whoever strikes first', () => {
  for (const [c, a, e, winner, life] of REF.wins) {
    const monster = beast(a, e), it = rules[monster.kind], s = it.create(monster);
    if (life) assert.equal(it.life(s), BigInt(life));
    for (const first of ['player', 'monster']) {
      const r = resolve(createFight({ player: { kind: 'tree', c }, monster, first })), want = winner === 'P' || (winner === 'tie' && first === 'player') ? 'player' : 'monster';
      assert.equal(r?.fight.winner, want, JSON.stringify([c, a, e, first]));
    }
  }
  console.log(`winners compared: ${REF.wins.length} matchups`);
});
test('damage after a win, capped or not: same tree as the Python rule', () => {
  const big = l => { const c = l.map(BigInt); while (c.length && !c.at(-1)) c.pop(); return c; }, n = {};
  for (const [[c, whole], a, e, after, kind] of REF.damage) {
    const f = createFight({ player: { kind: 'tree', state: { c: big(c), whole: big(whole) } }, monster: beast(a, e) }), r = resolve(f), name = JSON.stringify([c, a, e]);
    assert.ok(r, name); assert.equal(r.fight.winner, after ? 'player' : 'monster', name); n[kind] = (n[kind] ?? 0) + 1; if (!after) continue;
    assert.equal(r.event.capped, kind !== 'exact', name); if (r.event.capped) assert.equal(r.event.damage.ended, kind, name);
    assert.deepEqual(r.fight.player.state, { c: big(after[0]), whole: big(after[1]) }, name);
  }
  console.log('damage compared:', n);
});
test('bounds contain the exact value, whenever it can be known', () => {
  let n = 0; const inside = (x, b, name) => { const lo = { lo: b.lo, hi: b.lo }, hi = { lo: b.hi, hi: b.hi }; assert.notEqual(atMost(lo, x), false, name); assert.notEqual(atMost(x, hi), false, name); n++; };
  for (let k = 0; k < 6; k++) for (let m = 1n; m < 7n; m++) for (let p = 1n; p < 9n; p++) { const x = growExact(k, m, p); if (x !== null) inside(x, grow(k, { lo: num(m), hi: num(m) }, p), `f ${k} ${m} ${p}`); }
  for (const s of [[1], [0, 1], [1, 1], [2, 1], [1, 1, 0], [0, 0, 1, 0], [2, 2], [3, 1, 0], [1, 2]]) {
    const d = dragon.create({ spikes: s }), x = dragon.life(d); let v = 1n; for (const [k, m] of d.segs) v = dragonSize(k, m, v);
    if (x !== null) { assert.notEqual(atMost({ lo: v.lo, hi: v.lo }, x), false); n++; }
  }
  for (const b of [2n, 3n, 10n]) for (const e of [1n, 5n, 300n, 5000n]) inside(b ** e, powSize(b, { lo: num(e), hi: num(e) }), `${b}^${e}`);
  console.log(`bounds: ${n} checks`);
});
test('capped results do not depend on when auto-resolve is pressed', () => {
  for (const [c, monster] of [[[3, 2, 0, 4], { kind: 'dragon', spikes: [2, 2, 2] }], [[0, 0, 4], { kind: 'cell', arms: [10, 10], nuclei: 100 }], [[5, 1, 1], { kind: 'dragon', spikes: [3, 3, 3] }]]) for (const first of ['player', 'monster']) {
    let f = createFight({ player: { kind: 'tree', c }, monster, first }); const end = resolve(f).fight;
    for (let i = 0; i < 41; i++) { f = strike(f).fight; if (i % 5 === 0) assert.deepEqual(resolve(f).fight, end); }
    assert.deepEqual(load(save(end)), end);
  }
});
test('a dragon with 3 segments of 2 spikes is 3 (3 arrows) 3, and of 3 spikes is 3 (4 arrows) 3', () => {
  const lo = (...spikes) => atLeast(dragon.bounds(dragon.create({ spikes }))), t = 3n ** 27n;
  assert.deepEqual(lo(2, 2, 2), { base: 3n, arrows: 2, times: t });
  assert.deepEqual(lo(3, 3, 3), { base: 3n, arrows: 3, times: { base: 3n, arrows: 2, times: t } });
  let s = dragon.create({ spikes: [1, 1] }), h = 0n, n; while (s) { n = s.n; s = dragon.hit(s).state; h++; }
  assert.equal(n + 1n, 27n); assert.equal(h, dragon.life(dragon.create({ spikes: [1, 1] })));             // counting it out: 3^3 = 27
});
test('Googolplex takes exactly googolplex empty cells, and the printed lower bound is right', () => {
  const g = cell.create({ arms: [10, 10], nuclei: 100 }), G = (10n ** 101n - 1n) / 9n;
  assert.deepEqual(cell.skip(g, 1n, G).state, { arms: 10n, cells: [[10n ** 100n, 10n ** 100n, 1n]], freed: 0n, outer: [] });
  assert.equal(cell.life(g), null); assert.deepEqual(atLeast(cell.bounds(g)), { base: 10n, arrows: 1, times: 10n ** 100n });
  assert.deepEqual(cell.skip(g, 1n, G + 3n).state.cells, [[10n ** 100n - 1n, 10n ** 100n - 2n, 9n], [10n ** 100n - 3n, 10n ** 100n - 3n, 10n]]);
});
test('a finished or unknown fight is never guessed', () => {
  const huge = { kind: 'tree', c: [0, 0, 0, 5] };
  assert.equal(resolve(createFight({ player: huge, monster: huge })), null);
  const f = playOut(createFight({ player: { kind: 'tree', c: [1] }, monster: { kind: 'stack', n: 1 } }));
  assert.throws(() => strike(f)); assert.throws(() => resolve(f));
});
test('strike leaves the old fight untouched, and saving round-trips', () => {
  const f = createFight({ player: { kind: 'tree', c: [0, 2] }, monster: { kind: 'cell', arms: 3, nuclei: 2 } }), before = save(f);
  const g = strike(f).fight; assert.equal(save(f), before); assert.deepEqual(load(save(g)), g); assert.deepEqual(targets(f), [[2n, 2n]]);
  const again = createFight({ player: { kind: 'tree', state: g.player.state }, monster: { kind: 'stack', n: 1 } }); assert.deepEqual(again.player.state, g.player.state);
});
test('modes', () => {
  const setup = { player: { kind: 'tree', c: [0, 1] }, monster: { kind: 'cell', arms: 2, nuclei: 1 } };
  const m = createSession(setup, { replyDelay: 500 }), seen = []; m.on(e => seen.push(e.type === 'hit' ? e.by : e.type));
  m.tick(9999); assert.equal(seen.length, 0);                                    // manual waits for the player
  assert.ok(m.strike()); assert.ok(!m.strike());                                 // no double strike
  m.tick(499); assert.equal(seen.length, 1); m.tick(1); assert.deepEqual(seen, ['player', 'monster']);
  const a = createSession(setup, { mode: 'auto', turnsPerSecond: 10 }); let hits = 0; a.on(e => { if (e.type === 'hit') hits++; });
  assert.ok(!a.strike()); a.tick(300); assert.equal(hits, 3); a.tick(1e6);
  const r = createSession(setup); r.strike(); r.resolve(); m.setMode('auto'); m.tick(1e6);
  assert.deepEqual(a.fight, r.fight); assert.deepEqual(m.fight, r.fight); assert.ok(!r.resolve());
});
test('the logic never touches the page, a clock or anything outside engine/', () => {
  const dir = new URL('../engine/', import.meta.url);
  for (const f of readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js'))) {
    const code = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
    assert.doesNotMatch(code, /\b(document|window|requestAnimationFrame|setTimeout|setInterval|Date|performance|Math\.random)\b/, f);
    for (const [, from] of code.matchAll(/from '([^']+)'/g)) assert.ok(new URL(from, new URL(f, dir)).href.startsWith(dir.href), f);
  }
});
