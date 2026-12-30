// Buttons, playback and the step animations.
{
const $ = id => document.getElementById(id), stage = $('stage');
const LABEL = h => { const b = badge(h); return b.eyes ? `${HUES[b.hue]} ${num(b.eyes)}-eyed` : HUES[b.hue]; };
const HUES = ['Green', 'Blue', 'Red', 'Violet', 'White'];
const PRE = [['ω', '(0 0)'], ['ω·2', '((0) 0)'], ['ω²', '((0 0) 0)'], ['ω<sup>ω</sup>', '(0 (0))'], ['ε₀', '(0 0 0)'], ['Blue leaf', 'b0', 4], ['Blue stem', 'b(0)', 2], ['Red leaf', 'r0'], ['Painted', '(b0 r(0) 0)'], ['One eye', '5:0', 3], ['Hundred eyes', '104:(104:0 0)'], ['Watchers', '9:(7:(6:0 0) 40:0 14:(5:0 0))'], ['Three fat branches', '((0 0 0) (0 0) 0)'], ['Four leaves', '(0 0 0 0)'], ['Five leaves', '(0 0 0 0 0)'], ['Bushy', '((0 0) (0 0) (0 0) (0 0))'], ['Lopsided', '(0 (0) 0 (0 0))']];
const SPEED = [['Slow', 1.7], ['Normal', .8], ['Fast', .22], ['Rush', 0]];
let mode = 'build', tree = 0, sel = [], undo = [], redo = [], speed = 1, real = false;
let hist = [], at = 0, playing = false, anim = null, wait = 0, dead = '';
const num = x => x.toLocaleString('en-US'), many = (n, w) => `${num(n)} ${w}${n === 1 ? '' : 's'}`;
const sizeOf = id => { const s = Plex.size(id), l = Plex.lg(id); if (s < 1e9) return num(s); const e = Math.floor(l); return `${(10 ** (l - e)).toFixed(1)} × 10<sup>${num(e)}</sup>`; };
function nameOf(id) {
  if (id === null) return '';
  const top = Plex.tint(id), v = `ϑ(Ω<sup>ω</sup>${top > 1 ? '·' + num(top) : ''})`;
  if (top) return Plex.size(id) > 1 ? `above ${v}` : top > 1 ? v : `${v}, the small Veblen ordinal`;
  if (Plex.core(id) === 0) return num(Plex.high(id));
  const w = Plex.wide(id); if (w > 2) return id === Plex.make([0, 0, 0]) ? 'ε₀' : 'above ε₀';
  if (Plex.size(id) < 400 && Plex.high(id) < 60) { const s = Plex.show(Plex.cnf(id)); if (s.length < 260) return s; }
  return 'between ω and ε₀, with a very long name';
}
// ---- the worker that plays the game
let W = null, job = 0, busy = 0, ids = new Map(), epoch = -1, resend = false;
const spawn = done => {
  let w; const local = () => { const g = makeGame(); return { postMessage: m => setTimeout(() => { let r; try { r = g(m); } catch (e) { r = { job: m.job, error: String(e) }; } done(r); }, 0), terminate() { done = () => {}; } }; };
  try { w = new Worker('engine.js'); } catch { return local(); }
  let live = false; const early = []; let inner = null;
  w.onmessage = e => { live = true; done(e.data); };
  w.onerror = e => { e.preventDefault?.(); if (live) done({ job, error: 'worker stopped' }); else { inner = local(); early.forEach(m => inner.postMessage(m)); } };
  return { postMessage: m => { if (inner) return inner.postMessage(m); if (!live) early.push(m); w.postMessage(m); }, terminate() { w.terminate(); inner?.terminate(); } };
};
function absorb(r) {
  if (r.epoch !== epoch) { epoch = r.epoch; ids = new Map(); }
  const a = r.nodes; for (let i = 0; i < a.length;) { const id = a[i++], h = a[i++], n = a[i++], k = []; for (let j = 0; j < n; j++) k.push(ids.get(a[i++])); ids.set(id, Plex.make(k, h)); }
  return ids.get(r.root);
}
function reply(r) {
  if (r.job !== job) return; busy = 0;
  if (r.error) { dead = 'The next tree is too big for this page to store, so it stops here. The game itself would carry on.'; playing = false; ui(); return; }
  const prev = hist.at(-1), id = r.root === null ? null : absorb(r);
  if (r.steps === undefined) prev.stored = r.stored; else hist.push({ id, c: r.c, steps: r.steps, stored: r.stored });
  if (hist.length > 400) { const d = Math.min(at, hist.length - 400); hist.splice(0, d); at -= d; }
  if (Plex.count() > roomy || Plex.load() > 1.2e7) tidy();
  pump();
}
let roomy = 1.5e6;
function tidy() {                    // drop trees nothing points to any more
  const cutTo = Math.min(at, Math.max(0, hist.length - 4)); hist.splice(0, cutTo); at -= cutTo;
  const keep = [0, View.root, tree, ...undo, ...redo, ...hist.filter(h => h.id !== null).map(h => h.id)];
  const now = Plex.compact(keep), m = new Map(keep.map((k, i) => [k, now[i]])), f = x => m.get(x) ?? 0;
  tree = f(tree); undo = undo.map(f); redo = redo.map(f); hist.forEach(h => { if (h.id !== null) h.id = f(h.id); }); View.remap(f); anim = null; ids = new Map(); resend = true; roomy = Math.max(1.5e6, Plex.count() * 2);
}
function ask() { const h = hist.at(-1); if (busy || dead || !h || h.id === null) return; busy = performance.now(); W.postMessage({ job, go: 1, ms: speed === 3 ? 60 : 0, max: speed === 3 ? 1e9 : 1, resend }); resend = false; }
const pump = () => { if (mode === 'run' && hist.length - 1 - at < 2 && (playing || wait)) ask(); };
function begin() {
  W?.terminate(); job++; W = spawn(reply); busy = performance.now(); epoch = -1; dead = ''; anim = null; wait = 0;
  hist = [{ id: tree, c: +$('c0').value || 0, steps: 0, stored: 0 }]; at = 0; resend = false;
  W.postMessage({ job, start: Plex.write(tree).text, c: hist[0].c }); View.select(null); View.setRoot(tree); View.home();
}
// ---- look ahead: play the game silently for a second to see whether it ends
let L = null, ljob = 0, look = '', lt = 0;
function lookAhead() {
  clearTimeout(lt); L?.terminate(); L = null; look = 'Looking ahead…'; const j = ++ljob;
  lt = setTimeout(() => { L = spawn(r => { if (j !== ljob || r.epoch === undefined && !r.error) return; if (r.steps === undefined && !r.error) return; const s = r.steps;
      look = r.error ? 'Too big to look ahead.' : r.root === null ? `This game lasts exactly ${many(s, 'step')}.` : `Too long to finish here: still going after ${many(s, 'step')}.`; L?.terminate(); L = null; ui(); });
    const c = +$('c0').value || 0; L.postMessage({ job: j, start: Plex.write(tree).text, c }); L.postMessage({ job: j, go: 1, ms: 900, max: 1e9, quiet: true }); }, 350);
}
// ---- one step as a list of phases, each a pose for the drawing
const ease = t => t * t * (3 - 2 * t), ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
function describe(A, n) {
  const k = Plex.kids(A), l = Plex.active(A); const h = Plex.hue(A), to = h ? LABEL(h - 1).toLowerCase() : '', was = LABEL(h);
  if (!k.length) return h ? `${was} leaf: it drops to ${to} and sprouts ${n ? many(n + 1, 'green leaf').replace('leafs', 'leaves') : 'one green leaf'}.` : 'The last leaf is cut.';
  if (k.length === 1) return h ? `${was} stem: its branch is cut, then the stem drops to ${to} and carries ${n ? many(n + 1, 'copy').replace('copys', 'copies') : 'one copy'} of the bigger of old and new.` : 'One branch only, so the root falls away.';
  return `Cut the ${ORD[l] || l + 1 + 'th'} branch, then ${n ? `nest the tree in itself ${n === 1 ? 'once' : many(n, 'time')}, ${l === 1 ? 'one copy' : l + ' copies'} each round` : 'nest zero times'}.`;
}
function makeAnim(A, to, n) {
  const k = Plex.kids(A), m = k.length, h = Plex.hue(A), z = Plex.kids(to ?? 0), P = [];
  if (Math.max(m, z.length) > 300) return null;
  const fan = (t, from) => ({ id: to, stem: from ? 1 : Math.min(1, t * 2), kids: z.map((c, i) => from ? { id: c, m: 1, i: 0, m2: z.length, i2: i, t, k: 1 } : { id: c, m: z.length, i, m2: z.length, i2: i, t: 0, k: Math.max(0, t * 1.6 - .6 * Math.min(1, i / z.length + .3)) * (1 + .25 * Math.sin(t * 3.14)) }) });
  if (h && !m) { P.push([.6, () => ({ id: A, stem: 1, kids: [] }), A], [.3, t => ({ id: A, stem: 1 - t, kids: [] }), to], [1.1, t => fan(t), to]); }
  else if (h && m === 1) {
    const X = z[0], one = (id, q) => ({ id, m: 1, i: 0, m2: 1, i2: 0, t: 0, k: 1, ...q });
    P.push([.5, () => ({ id: A, stem: 1, kids: [one(k[0], { hot: 1 })] }), A]);
    if (X !== k[0]) P.push([.35, t => ({ id: A, stem: 1, kids: [one(k[0], { hot: 1, k: 1 - t })] }), A], [.45, t => ({ id: A, stem: 1, kids: [one(X, { k: t })] }), to]);
    P.push([.9, t => fan(t, 1), to]);
  } else if (!m) P.push([.5, t => ({ id: A, stem: 1 - t, kids: [] }), A]);
  else if (m === 1) P.push([.45, t => ({ id: A, stem: 1 - t, kids: [{ id: k[0], m: 1, i: 0, m2: 0, i2: 0, t, k: 1 }] }), to]);
  else {
    const l = Plex.active(A), seq = [to]; let x = to; for (let i = 0; i < n; i++) seq.push(x = Plex.kids(x)[0]); seq.reverse();
    const A0 = seq[0], k0 = Plex.kids(A0), hot = i => i === l || (i === 0 && k[0] !== 0), put = (id, i, q) => ({ id, m, i, m2: m, i2: i, t: 0, k: 1, ...q });
    P.push([.5, () => ({ id: A, stem: 1, kids: k.map((c, i) => put(c, i, { hot: hot(i) })) }), A]);
    if (k[0] !== 0 && A0 === k[0]) P.push([.6, t => ({ id: A, stem: 1 - t, kids: k.map((c, i) => i ? put(c, i, { k: 1 - t }) : put(c, 0, { m2: 0, t })) }), A0]);
    else {
      const same = i => k0[i] === k[i];
      P.push([.4, t => ({ id: A, stem: 1, kids: k.map((c, i) => put(c, i, same(i) ? {} : { k: 1 - t, hot: true })) }), A]);
      P.push([.45, t => ({ id: A0, stem: 1, kids: k0.map((c, i) => put(c, i, { m2: k0.length, t, k: same(i) ? 1 : t })) }), A0]);
    }
    if (seq.some(x => Plex.kids(x).length > 300)) return null; const rounds = []; for (let i = 1; i <= n; i++) if (i <= 9 || i > n - 2) rounds.push(i);
    rounds.forEach((r, j) => { const Q = seq[r], q = Plex.kids(Q), z = q.length;
      P.push([Math.max(.13, .75 * .8 ** j), t => ({ id: Q, stem: t, kids: q.map((c, i) => i ? { id: c, m: z, i, m2: z, i2: i, t: 0, k: t } : { id: c, m: 0, i: 0, m2: z, i2: 0, t, k: 1 }) }), Q, r]); });
  }
  return { P, i: 0, t: 0, n };
}
function show(h) { View.setRoot(h.id ?? 0); if (h.id === null) View.snap(); }
function advance() {
  const a = hist[at], b = hist[++at], home = View.atHome; wait = 0;
  const how = a.id !== null && b.steps === 1 && speed < 3 && home && makeAnim(a.id, b.id, a.c);
  if (how) anim = { ...how, next: b }; else { show(b); hold = SPEED[speed][1] * .6; }
  pump(); ui();
}
let hold = 0;
function tick(dt) {
  if (anim) {
    const p = anim.P[anim.i], v = SPEED[speed][1]; anim.t += v ? dt / (p[0] * v) : 9;
    if (anim.t >= 1) { anim.t = 0; if (++anim.i >= anim.P.length) { show(anim.next); hold = .35 * v; anim = null; ui(); } }
    return;
  }
  if (hold > 0) { hold -= dt; return; }
  if (mode === 'run' && (playing || wait)) { if (at < hist.length - 1) { if (speed === 3 && playing) at = hist.length - 2; advance(); } else { if (hist[at].id === null) { playing = false; wait = 0; ui(); } pump(); } }
}
// ---- build
const like = (t, kids) => Plex.make(kids, Plex.hue(t));      // same colour, other children
const at0 = p => p.reduce((t, i) => Plex.kids(t)[i], tree);
const swap = (t, p, f) => p.length ? like(t, Plex.kids(t).map((c, i) => i === p[0] ? swap(c, p.slice(1), f) : c)) : f(t);
function setTree(t, s = [], keep) { if (!keep) { undo.push(tree); redo = []; if (undo.length > 200) undo.shift(); } tree = t; sel = s; View.setRoot(tree); View.select(sel.length ? sel : null); $('txt').value = Plex.write(tree).text; $('txt').removeAttribute('aria-invalid'); $('err').hidden = true; save(); lookAhead(); ui(); }
function op(o) {
  const last = sel.at(-1), par = sel.slice(0, -1);
  if (o === 'undo' && undo.length) { redo.push(tree); return setTree(undo.pop(), [], 1); }
  if (o === 'redo' && redo.length) { undo.push(tree); return setTree(redo.pop(), [], 1); }
  if (o === 'add') return setTree(swap(tree, sel, t => like(t, [...Plex.kids(t), 0])), sel);
  if (o === 'more' || o === 'less') o = 'h' + Math.max(0, Math.min(Plex.TOP, Plex.hue(at0(sel)) + (o === 'more' ? 1 : -1)));
  if (o[0] === 'h') return setTree(swap(tree, sel, t => Plex.make(Plex.kids(t), +o.slice(1))), sel);
  if (o === 'wrap') return setTree(swap(tree, sel, t => Plex.make([t])), [...sel, 0]);
  if (o === 'del') return sel.length ? setTree(swap(tree, par, t => like(t, Plex.kids(t).filter((_, i) => i !== last))), par) : setTree(0);
  if (o === 'dup' && sel.length) return setTree(swap(tree, par, t => { const k = [...Plex.kids(t)]; k.splice(last, 0, k[last]); return like(t, k); }), [...par, last + 1]);
  const d = o === 'left' ? -1 : 1; if (o === 'left' || o === 'right') return setTree(swap(tree, par, t => { const k = [...Plex.kids(t)]; [k[last], k[last + d]] = [k[last + d], k[last]]; return like(t, k); }), [...par, last + d]);
}
const save = () => { try { localStorage.setItem('plexydra', JSON.stringify({ t: Plex.write(tree).text, c: $('c0').value, speed, real })); } catch {} };
// ---- what the page says
function ui() {
  const run = mode === 'run', h = hist[at], id = run ? h.id : tree;
  $('build').hidden = run; $('run').hidden = !run; $('build').style.display = run ? 'none' : 'contents'; $('run').style.display = run ? 'contents' : 'none';
  $('tb').setAttribute('aria-pressed', !run); $('tr').setAttribute('aria-pressed', run);
  $('name').innerHTML = nameOf(id);
  const over = run && id === null;
  $('info').innerHTML = (run ? `<b>Step ${num(h.c - hist0())}</b>counter ${num(h.c)}<br>` : '') + (over ? '' : `${sizeOf(id)} knot${id !== null && Plex.size(id) === 1 ? "" : "s"}${run && h.stored && Plex.size(id) > h.stored * 1.5 ? `<br>only ${num(h.stored)} different ones` : ''}`);
  let m = '';
  if (!run) m = look + (sel.length ? '' : ' Tap a branch to change that part.');
  else if (over) m = `Slain after exactly ${many(h.c - hist0(), 'step')}.`;
  else if (dead && at === hist.length - 1) m = dead;
  else if (anim) m = describe(hist[at - 1].id, anim.n);
  else if (busy && performance.now() - busy > 500 && at === hist.length - 1) m = `Working out the next step… ${Math.round((performance.now() - busy) / 1000)} s`;
  else if (speed === 3 && playing) m = `Rush: every step is played, but only one in ${num(Math.max(1, h.steps))} is drawn.`;
  else m = `Next: ${describe(id, h.c).replace(/^./, c => c.toLowerCase())}`;
  if ($('msg').innerHTML !== m) $('msg').innerHTML = m;
  $('play').textContent = playing ? 'Pause' : 'Play'; $('play').disabled = $('step').disabled = over || (!!dead && at === hist.length - 1); $('back').disabled = at === 0;
  if (run) { const w = id === null ? { text: '' } : Plex.write(id, 260); $('text').textContent = w.text + (w.cut ? '…' : ''); }
  const k = sel.length ? Plex.kids(at0(sel.slice(0, -1))) : [], i = sel.at(-1), full = !run && Plex.kids(at0(sel)).length >= 12;
  const off = { add: full, dup: !sel.length || k.length >= 12, left: !i, right: !sel.length || i >= k.length - 1, del: tree === 0, undo: !undo.length, redo: !redo.length };
  const mine = run ? 0 : Plex.hue(at0(sel)); off.less = !mine; off.more = mine >= Plex.TOP; if (document.activeElement !== $('lab')) $('lab').value = mine;
  for (const b of $('ops').querySelectorAll('button')) { b.disabled = !!off[b.dataset.o]; if (b.dataset.o[0] === 'h') b.setAttribute('aria-pressed', !run && mine === +b.dataset.o[1]); }
  $('speed').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', i === speed));
  mouth(over ? 2 : run && playing ? 1 : 0);
}
let start0 = 0; const hist0 = () => start0;
const mouth = k => $('mouth').setAttribute('d', ['M-13 50Q0 62 13 49', 'M-9 53Q0 44 9 53Q0 66 -9 53', 'M-14 48Q0 68 14 47Q0 52 -14 48'][k]);
function go(m) {
  mode = m; playing = false; anim = null; hold = 0;
  if (m === 'run') { start0 = +$('c0').value || 0; begin(); } else { W?.terminate(); W = null; job++; busy = 0; hist = []; at = 0; View.setRoot(tree); View.select(sel.length ? sel : null); View.home(); }
  ui(); fitPad();
}
$('tb').onclick = () => mode === 'build' || go('build');
$('tr').onclick = () => { if (mode === 'run') return; if ($('err').hidden) go('run'); else $('txt').focus(); };
$('play').onclick = () => { playing = !playing; if (playing) pump(); ui(); };
$('step').onclick = () => { playing = false; if (anim) { show(anim.next); anim = null; } hold = 0; wait = 1; pump(); ui(); };
$('back').onclick = () => { playing = false; wait = 0; hold = 0; anim = null; if (at) at--; show(hist[at]); ui(); };
$('again').onclick = () => go('run');
$('ops').onclick = e => { const b = e.target.closest('button'); if (b && !b.disabled) op(b.dataset.o); };
$('pre').innerHTML = PRE.map(([n], i) => `<button data-i="${i}">${n}</button>`).join('') + '<button data-i="r">Random</button>';
$('pre').onclick = e => { const i = e.target.closest('button')?.dataset.i; if (!i) return; const rnd = d => Plex.make(Array.from({ length: d > 3 ? 0 : d ? Math.floor(Math.random() * 3.4) : 2 + Math.floor(Math.random() * 3) }, () => rnd(d + 1)), Math.random() < .2 ? 1 + Math.floor(Math.random() ** 3 * 12) : 0); if (i !== 'r') $('c0').value = PRE[i][2] || 0; setTree(i === 'r' ? rnd(0) : Plex.parse(PRE[i][1])); View.home(); };
$('txt').oninput = e => { try { const s = e.target.value; if (s.length > 20000) throw Error('That is too long to type in here.'); const t = Plex.parse(s); setTree(t); e.target.value = s; } catch (x) { $('err').textContent = x.message; $('err').hidden = false; e.target.setAttribute('aria-invalid', 'true'); } };
$('c0').onchange = e => { e.target.value = Math.max(0, Math.min(999, Math.floor(+e.target.value) || 0)); save(); lookAhead(); ui(); };
$('speed').innerHTML = SPEED.map(([n], i) => `<button data-i="${i}">${n}</button>`).join('');
$('speed').onclick = e => { const b = e.target.closest('button'); if (b) { speed = +b.dataset.i; save(); ui(); } };
const setLook = v => { real = v; try { View.look(v); } catch (e) { console.warn(e); real = false; View.look(false); $('look').disabled = true; } document.body.classList.toggle('real', real); $('look').textContent = real ? 'Ink look' : 'Realistic look'; };
$('look').onclick = () => { setLook(!real); save(); };
$('lab').oninput = e => { const v = Math.floor(+e.target.value); if (e.target.value !== '' && v >= 0 && v <= Plex.TOP) op('h' + v); };
$('lab').onblur = () => ui();
$('ops').insertAdjacentHTML('afterbegin', HUES.map((n, i) => `<button class="hue h${i}" data-o="h${i}" aria-label="${n}" title="${n}"></button>`).join(''));
// ---- moving around
const mid = () => View.mid(), nudge = f => { View.stop(); View.zoom(f, ...mid()); };
$('zi').onclick = () => nudge(1.6); $('zo').onclick = () => nudge(1 / 1.6); $('home').onclick = () => View.home(); $('dive').onclick = () => View.dive(!View.diving);
const pts = new Map(); let moved = 0, tapOK = false;
const xy = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
stage.onpointerdown = e => { if (e.target.closest('button')) return; stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, xy(e)); tapOK = pts.size === 1; moved = 0; View.stop(); };
stage.onpointermove = e => {
  View.gaze = xy(e);
  const o = pts.get(e.pointerId); if (!o) return; const p = xy(e); moved += Math.hypot(p[0] - o[0], p[1] - o[1]);
  if (pts.size === 1) { if (moved > 6) View.pan(p[0] - o[0], p[1] - o[1]); }
  else if (pts.size === 2) { const q = [...pts].find(([k]) => k !== e.pointerId)[1], d0 = Math.hypot(o[0] - q[0], o[1] - q[1]), d1 = Math.hypot(p[0] - q[0], p[1] - q[1]); View.pan((p[0] - o[0]) / 2, (p[1] - o[1]) / 2); View.zoom(d1 / Math.max(d0, 1), (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
  pts.set(e.pointerId, p);
};
stage.onpointerup = stage.onpointercancel = e => { const had = pts.delete(e.pointerId); if (had && tapOK && moved <= 6 && e.type === 'pointerup' && mode === 'build') { const p = View.pick(...xy(e)); if (p) { sel = p; View.select(sel.length ? sel : null); ui(); } } };
stage.addEventListener('wheel', e => { e.preventDefault(); View.stop(); const u = e.deltaMode ? 30 : 1; View.zoom(Math.exp(-Math.max(-120, Math.min(120, e.deltaY * u)) * (e.ctrlKey ? .012 : .0035)), ...xy(e)); }, { passive: false });
addEventListener('keydown', e => {
  if (e.target.matches('input')) return; const k = e.key;
  if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'z' && mode === 'build') { e.preventDefault(); return op(e.shiftKey ? 'redo' : 'undo'); }
  if (e.metaKey || e.ctrlKey) return;
  if (k === '+' || k === '=') nudge(1.4); else if (k === '-') nudge(1 / 1.4); else if (k === 'Home') View.home();
  else if ((k === 'Backspace' || k === 'Delete') && mode === 'build') { e.preventDefault(); op('del'); }
  else if (k === ' ' && mode === 'run' && !e.target.matches('button')) { e.preventDefault(); $('play').click(); } else if (k === 'ArrowRight' && mode === 'run') $('step').click(); else if (k === 'ArrowLeft' && mode === 'run') $('back').click();
});
// ---- frames
const fitPad = () => View.size({ t: innerWidth < 560 ? 104 : 20, b: innerWidth < 560 ? 74 : 60 }), sizer = new ResizeObserver(fitPad); sizer.observe(stage);
let last = performance.now(), said = 0;
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now; tick(dt);
  const p = anim?.P[anim.i], gone = mode === 'run' && hist[at]?.id === null && !anim;
  const drawn = View.draw(dt, gone ? { id: 0, stem: 0, kids: [] } : p && p[1](ease(Math.min(1, anim.t))), p && p[2]);
  const r = View.rootAt, s = r ? r.s / 100 : 0; for (const pot of [$('potback'), $('pot')]) { pot.style.display = r && s < 60 ? '' : 'none'; if (r) pot.style.transform = `translate(${r.x - 50}px,${r.y - s * 4}px) rotate(${r.a}rad) scale(${s * .95})`; }
  if (now - said > 180) { said = now; const g = View.mag(); $('mag').innerHTML = g < .15 ? '' : `zoom ${g < 6 ? num(Math.round(10 ** g)) : '10<sup>' + num(Math.floor(g)) + '</sup>'}×${View.depth ? `<br>${many(View.depth, 'knot')} up` : ''}` + (View.ended ? '<br>the tree ends here' : ''); $('dive').setAttribute('aria-pressed', View.diving); $('dive').textContent = View.diving ? 'Stop' : 'Dive in'; if (busy) ui(); }
  requestAnimationFrame(loop);
}
let was = {}; try { was = JSON.parse(localStorage.getItem('plexydra')) || {}; } catch {}
let first = '((0 0 0) (0 0) 0)'; try { Plex.parse(was.t || first); first = was.t || first; } catch {}
$('c0').value = +was.c || 0; if (SPEED[was.speed]) speed = was.speed; if (View.ok) setLook(!!was.real);
tree = Plex.parse(first); View.setRoot(tree); fitPad(); View.snap(); setTree(tree, [], 1);
if (!View.ok) $('msg').textContent = 'This browser has no WebGL 2, so the tree can\'t be drawn.'; else requestAnimationFrame(loop);
}
