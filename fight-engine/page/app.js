// Joins the fight engine to the screen. The engine sends events; this file draws them. Clicks and time go the other way.
import { save, load } from '../engine/fight.js';
import { createSession } from '../engine/session.js';
import { createRun, finish, regrow, repot } from '../engine/run.js';
import { trophyFor } from '../engine/trophies.js';
import { createView } from './view.js';
import { num, about, change, ending, ordinal, spoils } from './words.js';
const $ = id => document.getElementById(id), hot = window.claude?.hot;
const SPEEDS = [1, 2, 4, 8, 15, 30, 60, 125, 250, 500, 1000, 5000, 20000];
let session, run, name = 'Totem', dirty = false;
const aim = k => { if (session.strike(k)) render(); };
const views = { player: createView($('p')), monster: createView($('m'), { onAim: aim }) };

function begin(setup, monsterName, mode = 'manual') {
  name = monsterName;
  session = createSession(setup, { mode, turnsPerSecond: SPEEDS[$('speed').value] });
  $('say').textContent = setup.first === 'monster' ? 'The monster strikes first.' : 'Your turn.';
  let resolved = null;
  session.on((e, fight) => {
    dirty = true; if (e.type === 'resolved') resolved = e;
    if (e.type === 'hit') {
      if (SPEEDS[$('speed').value] <= 8 || session.mode === 'manual') views[e.on].flinch();
      $('say').textContent = change(e);
    }
    if (e.type === 'over') {
      const home = finish(run, fight); run = home.run;
      $('say').textContent = ending(fight, resolved) + (fight.winner === 'player' ? spoils(home, fight.player.state) : ' Your tree can regrow for another try.');
    }
  });
  render();
}
function render() {
  dirty = false; const f = session.fight, mine = f.winner ? run.now : f.player.state, manual = session.mode === 'manual', over = !!f.winner;
  views.player.show(f.player.kind, mine); views.monster.show(f.monster.kind, f.monster.state, session.canStrike);
  $('ptext').textContent = about(f.player.kind, mine); $('mtext').textContent = about(f.monster.kind, f.monster.state);
  $('mname').textContent = name; $('whole').textContent = `Fully grown: ${ordinal(run.healthy)}. Pot: below ${ordinal({ c: run.pot })}`;
  $('prize').textContent = `Trophy: ${ordinal({ c: trophyFor({ kind: f.monster.kind, state: f.start.monster }) })}`; $('round').textContent = f.round === null ? 'More rounds than digits can write' : `Round ${num(f.round)}`;
  $('hit').disabled = !session.canStrike; $('resolve').disabled = over; $('keep').disabled = !over || !run.now;
  $('manual').setAttribute('aria-pressed', manual); $('auto').setAttribute('aria-pressed', !manual);
}
const int = id => { const e = $(id), v = Math.min(+e.max, Math.max(+e.min, Math.floor(+e.value) || 0)); e.value = v; return v; };
const ints = (id, lo, hi, most) => { const v = ($(id).value.match(/\d+/g) ?? ['2']).slice(0, most).map(x => Math.min(hi, Math.max(lo, +x))); $(id).value = v.join(', '); return v; };
const MONSTERS = {
  stack: () => ({ kind: 'stack', n: int('n') }),
  cell: () => ({ kind: 'cell', arms: ints('arms', 1, 12, 6), nuclei: int('nuclei') }),
  dragon: () => ({ kind: 'dragon', spikes: ints('spikes', 0, 9, 8), n: int('dn') }),
  googol: () => ({ kind: 'cell', arms: [10], nuclei: 100 }),
  googolplex: () => ({ kind: 'cell', arms: [10, 10], nuclei: 100 }),
};
const TREE = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'];
const POTS = { p2: [0, 0, 1], p24: [0, 0, 4], p3: [0, 0, 0, 1], p4: [0, 0, 0, 0, 1], p6: [0, 0, 0, 0, 0, 0, 1], p11: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] };
// how: 'fresh' uses the tree typed in, 'keep' the tree as it is, 'regrow' the same tree fully healed
function start(how) {
  const pot = POTS[$('pot').value];
  try { run = how === 'fresh' ? createRun(TREE.map(int), pot) : repot(how === 'regrow' ? regrow(run) : run, pot); }
  catch { $('say').textContent = 'That tree is too big for the pot. Pick a bigger pot or a smaller tree.'; return false; }
  begin({ player: { kind: 'tree', state: run.now }, monster: MONSTERS[$('kind').value](), first: $('first').value }, $('kind').selectedOptions[0].text);
  return true;
}
const fields = () => { for (const t of ['stack', 'cell', 'dragon']) document.querySelectorAll('.k-' + t).forEach(e => e.hidden = $('kind').value !== t); };
const speed = () => { const n = SPEEDS[$('speed').value]; $('speedtext').textContent = `${num(n)} ${n === 1 ? 'turn' : 'turns'} a second`; session?.setSpeed(n); };
$('hit').onclick = () => aim();
$('manual').onclick = () => { session.setMode('manual'); render(); };
$('auto').onclick = () => { session.setMode('auto'); render(); };
$('resolve').onclick = () => { if (!session.resolve() && !session.fight.winner) $('say').textContent = 'This fight is too close to prove who wins.'; render(); };
for (const how of ['fresh', 'keep', 'regrow']) $(how).onclick = () => start(how);
$('kind').onchange = fields; $('speed').oninput = speed;

const IDS = ['kind', 'n', 'arms', 'nuclei', 'spikes', 'dn', ...TREE, 'pot', 'first', 'speed'];
hot?.snapshot?.(() => ({ v3: IDS.map(i => $(i).value), fight: save(session.fight), run: save(run), name, mode: session.mode }));
function boot(d) {
  d?.v3?.forEach((v, i) => $(IDS[i]).value = v); fields(); speed();
  if (d?.v3 && d.run) {
    run = load(d.run); const f = load(d.fight);
    if (f.winner) start(run.now ? 'keep' : 'regrow'); else { begin(f, d.name, d.mode); session.restore(f); render(); }
  } else start('fresh');
  let last = performance.now();
  requestAnimationFrame(function frame(now) {
    const ms = Math.min(100, now - last); last = now;
    if (!views.player.busy && !views.monster.busy) session.tick(ms);
    if (dirty) render();
    requestAnimationFrame(frame);
  });
}
hot?.ready ? hot.ready(boot) : boot(hot?.data);
