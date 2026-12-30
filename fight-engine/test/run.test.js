import test from 'node:test';
import assert from 'node:assert/strict';
import { rules, createFight, resolve, save, load, UNKNOWN } from '../engine/fight.js';
import { createRun, regrow, finish, fit, graft, repot } from '../engine/run.js';
import { trophyFor, compare, match } from '../engine/trophies.js';
import { atMost } from '../engine/big.js';
const { tree, dragon } = rules;
let seed = 11; const rnd = n => (seed = (seed * 48271) % 2147483647) % n;
const T = spec => trophyFor({ kind: spec.kind, state: rules[spec.kind].create(spec) }), cell = (nuclei, ...arms) => ({ kind: 'cell', arms, nuclei }), drake = (n, ...spikes) => ({ kind: 'dragon', spikes, n });
const w = (k, m = 1) => [...Array(k).fill(0n), BigInt(m)];

test('a dragon can start at n = 3: one segment with k spikes is then 3 (k arrows) 3', () => {
  for (const [k, value] of [[1, 27n], [2, 3n ** 27n]]) { const s = dragon.create({ spikes: [k], n: 3 }); assert.ok(dragon.life(s) >= value && dragon.life(s) < 2n * value); }
  let s = dragon.create({ spikes: [1], n: 3 }), n, h = 0n; while (s) { n = s.n; s = dragon.hit(s).state; h++; }
  assert.equal(n + 1n, 27n); assert.equal(h, 43n); assert.equal(dragon.life(dragon.create({ spikes: [1], n: 3 })), 43n);
  // Three pieces w^k beat it, two do not
  for (let k = 2; k < 8; k++) assert.deepEqual(match({ kind: 'dragon', state: dragon.create({ spikes: [k], n: 3 }) }), { power: k, pieces: 3n });
});
test('trophy table', () => {
  assert.deepEqual(T({ kind: 'stack', n: 7 }), [7n]);
  assert.deepEqual([T(cell(100, 10)), T(cell(100, 10, 10)), T(cell(100, 10, 10, 10))], [w(2), w(2, 2), w(2, 3)]);
  for (let k = 1; k < 9; k++) assert.deepEqual(T(drake(3, k)), w(k + 1));
  assert.deepEqual(T(drake(3, 2, 1, 3)), [0n, 0n, 1n, 1n, 1n]);
  assert.deepEqual([T(cell(1, 2)), T(cell(5, 1, 1, 1, 1, 1, 1)), T(drake(1, 9))], [[2n], w(1, 3), w(2)]);      // cheap monsters pay little
});
test('no trophy is out of reach of the monster: at most the match for cells, one power above it for dragons', () => {
  for (let i = 0; i < 1500; i++) {
    const m = rnd(2) ? cell(rnd(6), ...Array.from({ length: 1 + rnd(5) }, () => 1 + rnd(4))) : drake(1 + rnd(4), ...Array.from({ length: 1 + rnd(5) }, () => rnd(5)));
    const t = T(m), x = match({ kind: m.kind, state: rules[m.kind].create(m) });
    assert.ok(compare(t, m.kind === 'cell' ? w(x.power, x.pieces) : w(x.power + 1)) <= 0, JSON.stringify(m));
  }
});
test('the pot: what fits goes on, the rest is cut down a power at a time', () => {
  assert.deepEqual(fit([5n, 0n, 2n], w(2, 3), w(2, 4)), [0n, 2n, 1n]);
  assert.deepEqual(fit([5n], w(4), w(2)), [0n, 1n]); assert.deepEqual(fit([], w(3), w(5)), w(3));
  assert.throws(() => createRun([0, 0, 4], w(2, 4))); assert.throws(() => repot(createRun([0, 0, 3], w(3)), w(2)));
  for (let i = 0; i < 2000; i++) {
    const pot = w(1 + rnd(5), 1 + rnd(4)), c = Array.from({ length: pot.length - 1 }, () => BigInt(rnd(5))), t = Array.from({ length: 1 + rnd(7) }, () => BigInt(rnd(4)));
    const got = fit(c, t, pot), all = c.map((x, i) => x + (got[i] ?? 0n)).concat(got.slice(c.length));
    assert.ok(compare(all, pot) < 0); assert.ok(compare(got, t) <= 0);
  }
});
test('long random runs: every fight decided, damage never pays, the pot always holds', () => {
  let fights = 0, wins = 0, healed = 0, capped = 0, cut = 0; const t0 = process.hrtime.bigint();
  for (let r = 0; r < 400; r++) {
    const pot = w(2 + rnd(6), 1 + rnd(5)); let run = createRun(Array.from({ length: pot.length - 1 }, () => rnd(4)), pot);
    for (let i = 0; i < 12; i++) {
      const monster = [() => ({ kind: 'stack', n: 1 + rnd(30) }), () => cell(rnd(8), ...Array.from({ length: 1 + rnd(3) }, () => 1 + rnd(5))), () => drake(1 + 2 * rnd(2), ...Array.from({ length: 1 + rnd(3) }, () => rnd(4)))][rnd(3)]();
      const f = resolve(createFight({ player: { kind: 'tree', state: run.now }, monster, first: rnd(2) ? 'player' : 'monster' })); assert.ok(f); fights++;
      const before = run.healthy, x = finish(run, f.fight); run = x.run;
      if (f.fight.winner === 'monster') { assert.equal(run.now, null); run = regrow(run); assert.deepEqual(run.healthy, before); continue; }
      wins++; healed += x.healed; capped += f.event.capped; cut += x.cut;
      assert.notEqual(run.now, UNKNOWN); assert.ok(compare(run.healthy.c, pot) < 0); assert.ok(compare(run.now.c, run.healthy.c) <= 0);
      assert.notEqual(atMost(tree.bounds(run.now, 1n), tree.bounds(run.healthy, 1n)), false);
      run.now.whole.forEach((x, i) => assert.ok(x <= run.now.c[i]));
      const lead = run.now.c.findLastIndex((x, i) => x > (run.now.whole[i] ?? 0n)); assert.ok(run.now.whole.every((x, i) => !x || i >= lead));
      assert.deepEqual(load(save(run)), run);
      if (rnd(6) === 0) run = regrow(run);
    }
  }
  console.log(`runs: ${fights} fights, ${wins} won, ${capped} capped, ${cut} trophies cut by the pot, ${healed} healed by a graft`);
});
