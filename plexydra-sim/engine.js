// The repaired Plexydra Game, with colours, on shared trees. No drawing code here, so check-engine.js can test it alone.
// A tree is a number (its id). Equal trees always get the same id, so a branch that appears a billion times is stored once.
// A child's id is always smaller than its parent's.
const makePlex = () => {
  let kids, hue, tint, load, index, size, lg, high, core, wraps, blocks, blk, pos, big, stepMemo, stepN;
  const LEAF = 0;
  function reset() { kids = []; hue = []; tint = []; load = 0; index = new Map(); size = []; lg = []; high = []; core = []; wraps = []; blocks = [{ n: 0, v: [] }]; blk = []; pos = []; big = []; stepMemo = new Map(); stepN = -1; make([]); }
  // Every knot has a label: 0 green, 1 blue, 2 red, 3 violet, 4 white, then plain numbers (view.js draws those with eyes).
  // hue is a knot's own label, tint the highest label anywhere in its tree.
  const TOP = 1e6, LETTER = ' brvw';
  function make(c, col = 0) {
    let k = col ? col + ':' : ''; for (let i = 0, j; i < c.length; i = j) { for (j = i + 1; c[j] === c[i]; j++); k += j - i > 1 ? c[i] + '*' + (j - i) + ',' : c[i] + ','; }
    let id = index.get(k); if (id !== undefined) return id;
    id = kids.length; load += c.length; if (id > 4e6 || load > 2.5e7 || c.length > 20000) throw Error('too big'); index.set(k, id); kids.push(c); hue.push(col);
    let n = 1, h = 0, top = 0, tn = col;
    for (const x of c) { n += size[x]; if (tint[x] > tn) tn = tint[x]; if (high[x] + 1 > h) h = high[x] + 1; if (lg[x] > top) top = lg[x]; }
    size.push(n); high.push(h); tint.push(tn);
    // (((x))) is x with three wraps. core is that x, the first knot that isn't a green one with a single child.
    const stem = c.length === 1 && !col; core.push(stem ? core[c[0]] : id); wraps.push(stem ? wraps[c[0]] + 1 : 0);
    // log10 of the size, still right when the size itself is too big for a number
    let s = 0; for (const x of c) s += 10 ** (lg[x] - top);
    lg.push(n < 1e15 ? Math.log10(n) : top + Math.log10(s));
    return id;
  }
  // ---- Jervell's order, with colour compared first, then the number of children, then the children from the right
  // Every core we ever compare is kept in one sorted list, cut into blocks. Placing a new one needs only its children's
  // places and a binary search, so nothing is ever compared twice. blk and pos give a core's place in the list.
  // Wraps: if b is coloured or has two or more children, x < b gives (x) < b, so they only matter when the cores are equal.
  const place = (x, y) => blk[x] === blk[y] ? pos[x] - pos[y] : blk[x].n - blk[y].n;
  function known(a, b) {             // both cores already placed
    const x = core[a], y = core[b];
    if (x === y) return wraps[a] - wraps[b];
    return x === LEAF ? -1 : y === LEAF ? 1 : place(x, y);
  }
  // Is the placed core y smaller than the new core x, whose children are placed? low is the biggest core known to be below x.
  // If y's child list is the smaller one, it only comes down to y's biggest child, so this walks down one path of the tree.
  function below(y, x, low) {
    const A = kids[x];
    for (;;) {
      if (y === LEAF || y === low || (low !== LEAF && place(y, low) < 0)) return true;
      const B = kids[y]; let lex = hue[y] - hue[x] || B.length - A.length;
      if (!lex) { let i = A.length - 1; while (i >= 0 && A[i] === B[i]) i--; lex = known(B[i], A[i]); }
      if (lex > 0) return false;     // y could still sit inside a child of x, but low covers those
      y = big[y];
    }
  }
  function put(x) {                  // place one core whose children are placed
    let m = LEAF; for (const c of kids[x]) if (c !== m && known(c, m) > 0) m = c;
    let low = big[x] = core[m], lo = low === LEAF ? 0 : blk[low].n, hi = blocks.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1, y = blocks[m].v[0]; if (below(y, x, low)) { lo = m; if (low === LEAF || place(y, low) > 0) low = y; } else hi = m - 1; }
    const B = blocks[lo], v = B.v; let i = 0, j = v.length;
    while (i < j) { const m = (i + j) >> 1, y = v[m]; if (below(y, x, low)) { i = m + 1; if (low === LEAF || place(y, low) > 0) low = y; } else j = m; }
    v.splice(i, 0, x); blk[x] = B; for (let k = i; k < v.length; k++) pos[v[k]] = k;
    if (v.length > 400) {
      const N = { n: 0, v: v.splice(200) }; blocks.splice(lo + 1, 0, N);
      for (let k = 0; k < N.v.length; k++) { blk[N.v[k]] = N; pos[N.v[k]] = k; }
      for (let k = lo + 1; k < blocks.length; k++) blocks[k].n = k;
    }
  }
  function cmp(a, b) {
    const st = [core[a], core[b]];
    while (st.length) {
      const x = st[st.length - 1]; if (x === LEAF || blk[x]) { st.pop(); continue; }
      let ready = true, was = -1; for (const c of kids[x]) { if (c === was) continue; was = c; const y = core[c]; if (y !== LEAF && !blk[y]) { st.push(y); ready = false; } }
      if (ready) { put(x); st.pop(); }
    }
    return Math.sign(known(a, b));
  }
  // Which child is active, and which rule applies.
  function active(t) {
    const c = kids[t]; if (c.length < 2) return 0;
    for (let i = 1; i < c.length; i++) if (c[i] !== LEAF) return i;
    return c.length - 1;
  }
  // One step with counter n. Returns null when a bare leaf is cut: the game is over.
  function step(t, n) {
    if (t === LEAF) return null;
    if (stepN !== n) { stepMemo.clear(); stepN = n; }
    const st = [t];
    while (st.length) {
      const x = st[st.length - 1]; if (stepMemo.has(x)) { st.pop(); continue; }
      const c = kids[x];
      if (!c.length) { stepMemo.set(x, make(Array(n + 1).fill(LEAF), hue[x] - 1)); st.pop(); continue; }     // a coloured leaf bursts
      if (c.length === 1 && !hue[x]) { stepMemo.set(x, c[0]); st.pop(); continue; }
      const l = active(x); let wait = false;
      for (const y of [c[l], c[0]]) if (y !== LEAF && !stepMemo.has(y)) { st.push(y); wait = true; }
      if (wait) continue;
      if (c.length === 1) {           // a coloured stem fades and splits into n + 1
        let y = make(c[0] === LEAF ? [] : [stepMemo.get(c[0])], hue[x]); if (cmp(c[0], y) > 0) y = c[0];
        stepMemo.set(x, make(Array(n + 1).fill(y), hue[x] - 1));
      } else stepMemo.set(x, build(x, l, n).at(-1));
      st.pop();
    }
    return stepMemo.get(t);
  }
  // A0, A1 ... up to An for a tree with two or more children whose active children are already stepped.
  function build(x, l, n) {
    const c = kids[x], h = hue[x], right = (c[l] === LEAF ? [] : [stepMemo.get(c[l])]).concat(c.slice(l + 1));
    let cur;
    if (c[0] !== LEAF) { cur = make([stepMemo.get(c[0]), ...c.slice(1)], h); if (cmp(c[0], cur) > 0) cur = c[0]; }
    else cur = make([...Array(l).fill(c[l]), ...right], h);
    const out = [cur];
    for (let k = 0; k < n; k++) out.push(cur = make([...Array(l).fill(cur), ...right], h));
    return out;
  }
  // Written form: 0 for a leaf, brackets for children, and in front of either a letter (b0) or a label number and colon (7:0).
  function parse(s) {
    if (!s.trim()) throw Error('Write a tree, such as (0 0 0).');
    const st = [[]], cols = [], alone = 'A label goes right before a bracket or a 0, such as b0, 7:0 or b(0 0).'; let col = -1;
    for (const [w, num] of s.replace(/[\s,]+/g, ' ').matchAll(/([1-9]\d*) ?:|[^ ]/g)) {
      const ch = w[0].toLowerCase();
      if ('([0'.includes(ch) && !num) {
        if (ch === '0') st.at(-1).push(make([], Math.max(col, 0))); else { st.push([]); cols.push(Math.max(col, 0)); }
        col = -1; continue;
      }
      if (col >= 0) throw Error(alone);
      if (num) { col = +num; if (col > TOP) throw Error('Labels go up to 1,000,000 here.'); }
      else if (')]'.includes(ch)) { if (st.length < 2) throw Error('There is a closing bracket too many.'); const c = st.pop(); st.at(-1).push(make(c, cols.pop())); }
      else if ('gbrvw'.includes(ch)) col = 'gbrvw'.indexOf(ch);
      else throw Error(/\d/.test(ch) ? 'A label number needs a colon after it, such as 7:0 or 7:(0 0).' : `"${w}" doesn't belong here. Use brackets, 0 for a leaf, and b, r, v, w or a number like 7: for labels.`);
    }
    if (col >= 0) throw Error(alone);
    if (st.length > 1) throw Error(`${st.length - 1} bracket${st.length > 2 ? 's are' : ' is'} still open.`);
    if (st[0].length > 1) throw Error('That is several trees. Put them in one pair of brackets.');
    return st[0][0];
  }
  function write(t, max = Infinity) {      // stops after max characters
    let out = ''; const st = [t];
    while (st.length) {
      if (out.length > max) return { text: out.slice(0, max), cut: true };
      const x = st.pop();
      if (typeof x === 'string') { out += x; continue; }
      const c = kids[x]; if (hue[x]) out += LETTER[hue[x]] || hue[x] + ':';
      if (!c.length) { out += '0'; continue; }
      out += '('; st.push(')');
      for (let i = c.length - 1; i >= 0; i--) { st.push(c[i]); if (i) st.push(' '); }
    }
    return { text: out, cut: false };
  }
  function stored(t) { const seen = new Uint8Array(t + 1); let n = 0; seen[t] = 1; for (let i = t; i >= 0; i--) if (seen[i]) { n++; for (const c of kids[i]) seen[c] = 1; } return n; }
  // Forget every tree that is not inside one of these roots. Returns the roots' new ids.
  function compact(roots) {
    const top = Math.max(...roots), keep = new Uint8Array(top + 1), map = new Int32Array(top + 1), old = kids, oh = hue;
    for (const r of roots) keep[r] = 1;
    for (let i = top; i >= 0; i--) if (keep[i]) for (const c of old[i]) keep[c] = 1;
    reset();
    for (let i = 0; i <= top; i++) if (keep[i]) map[i] = make(old[i].map(c => map[c]), oh[i]);
    return roots.map(r => map[r]);
  }
  // Names for trees with at most two children per node: Cantor normal form, [[exponent, coefficient], ...] descending.
  const fin = n => n ? [[[], n]] : [];
  function cc(a, b) { for (let i = 0; i < a.length && i < b.length; i++) { const e = cc(a[i][0], b[i][0]); if (e) return e; if (a[i][1] !== b[i][1]) return Math.sign(a[i][1] - b[i][1]); } return Math.sign(a.length - b.length); }
  function add(a, b) { if (!b.length) return a; const e = b[0][0], o = a.filter(t => cc(t[0], e) > 0), s = a.find(t => !cc(t[0], e)); return [...o, [e, b[0][1] + (s ? s[1] : 0)], ...b.slice(1)]; }
  const pw = e => [[e, 1]], mulPw = (e, a) => a.map(([x, c]) => [add(e, x), c]);
  function cnf(t) {
    const k = kids[t]; if (!k.length) return []; if (k.length > 2) return null;
    if (k.length === 1) { const c = cnf(k[0]); return c && add(c, fin(1)); }
    const x = cnf(k[0]), a = cnf(k[1]); if (!x || !a) return null;
    const lim = pw(add(a, fin(1))), hi = x.filter(p => cc(p[0], lim) >= 0), lo = x.filter(p => cc(p[0], lim) < 0);
    return [...hi, ...mulPw(pw(a), add(fin(1), lo))].reduce((s, p) => add(s, [p]), []);
  }
  const show = o => o.length ? o.map(([e, c]) => { if (!e.length) return String(c); const s = show(e); return 'ω' + (s === '1' ? '' : `<sup>${s}</sup>`) + (c > 1 ? '·' + c : ''); }).join(' + ') : '0';
  function wide(t) { const seen = new Set([t]), q = [t]; let m = 0; while (q.length) { const x = q.pop(); m = Math.max(m, kids[x].length); for (const c of kids[x]) if (!seen.has(c)) { seen.add(c); q.push(c); } } return m; }
  reset();
  return { LEAF, make, cmp, step, active, parse, write, stored, compact, wide, reset, cnf, show,
    TOP, hue: t => hue[t], tint: t => tint[t], load: () => load, kids: t => kids[t], core: t => core[t], size: t => size[t], lg: t => lg[t], high: t => high[t], count: () => kids.length };
};
const Plex = makePlex();
// The game itself, answering messages. The page runs it in a worker so that a slow step never freezes the drawing.
//   {start, c}        begin at a tree (as text) with counter c
//   {go, ms, max}     take steps for up to ms milliseconds or max steps; replies with the last tree
// New knots are sent once each, children first, as [id, label, number of children, children...].
function makeGame() {
  const P = makePlex(); let t = 0, c = 0, sent = new Uint8Array(1024), epoch = 0;
  function fresh(root) {
    if (sent.length <= root) { const s = new Uint8Array(root * 2 + 2); s.set(sent); sent = s; }
    const ids = [], st = [root]; if (!sent[root]) sent[root] = 1; else return new Int32Array(0);
    while (st.length) { const x = st.pop(); ids.push(x); for (const k of P.kids(x)) if (!sent[k]) { sent[k] = 1; st.push(k); } }
    if (ids.length > 1e6) throw Error('too big'); ids.sort((a, b) => a - b); let n = 0; for (const x of ids) n += 3 + P.kids(x).length; if (n > 8e6) throw Error('too big');
    const out = new Int32Array(n); let i = 0; for (const x of ids) { const k = P.kids(x); out[i++] = x; out[i++] = P.hue(x); out[i++] = k.length; out.set(k, i); i += k.length; }
    return out;
  }
  return m => {
    if (m.start !== undefined) { P.reset(); sent.fill(0); epoch++; t = P.parse(m.start); c = m.c; return { job: m.job, epoch, c, root: t, nodes: fresh(t), stored: P.stored(t) }; }
    if (m.resend) sent.fill(0);
    const from = c, T = Date.now(); let act = 0;
    do {
      act = t === null ? 0 : P.active(t); t = P.step(t, c++);
      if (t !== null && (P.count() > 1.5e6 || P.load() > 1e7)) { [t] = P.compact([t]); sent.fill(0); epoch++; }
    } while (t !== null && c - from < m.max && Date.now() - T < m.ms);
    if (t === null) return { job: m.job, epoch, c, root: null, steps: c - from };
    return { job: m.job, epoch, c, root: t, steps: c - from, act, nodes: m.quiet ? null : fresh(t), stored: m.quiet ? 0 : P.stored(t) };
  };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) { const g = makeGame(); onmessage = e => { let r; try { r = g(e.data); } catch (x) { r = { job: e.data.job, error: String(x.message || x) }; } postMessage(r, r.nodes ? [r.nodes.buffer] : []); }; }
if (typeof module !== 'undefined') module.exports = Object.assign(Plex, { makeGame, makePlex });
