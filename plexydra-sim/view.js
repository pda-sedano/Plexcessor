// Drawing. The tree is never unfolded in memory: each frame walks the shared tree from just above the camera and stops at
// branches off screen or smaller than about a pixel. The camera is stored relative to the knot it is looking at ("frame"),
// not the root, so numbers stay small however deep you go.
const View = (() => {
  const cv = document.getElementById('gl'), gl = cv.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const MAX = 60000, F = 9, buf = new Float32Array(MAX * F);
  const R = [0, .84, .66, .57, .5, .45, .41, .38, .35, .33, .31, .3, .29], SPREAD = [0, 0, .62, .95, 1.15, 1.25, 1.32, 1.36, 1.4];
  const ratio = m => R[m] || Math.max(.12, 3.4 / m);
  const lean = (m, i) => m === 1 ? .17 : (i / (m - 1) * 2 - 1) * (SPREAD[m] || 1.42) + .05;
  // how far a branch can reach from its base, in its own units
  let reach = []; const reachOf = id => { for (let i = reach.length; i <= id; i++) { const k = Plex.kids(i); let m = 0; for (const c of k) if (reach[c] > m) m = reach[c]; reach.push(k.length ? 1.1 + ratio(k.length) * m : 1.25); } return reach[id]; };
  // ---- WebGL: one stretched square per branch, outlined in the shader
  let prog, U = {}, vb;
  if (gl) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec4 seg; layout(location=1) in vec4 dat; layout(location=2) in float seed;
      uniform vec2 res; out vec2 p; flat out vec4 s, d; flat out float ink, sd;
      void main(){ vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1)); vec2 a=seg.xy,b=seg.zw,u=b-a; float L=max(length(u),1e-4); u/=L; vec2 v=vec2(-u.y,u.x);
        ink=clamp(dat.x*.2+.35,.5,6.); float w=(dat.w==1.?L*.36:max(dat.x,dat.y))+ink+1.5;
        vec2 q=mix(a-u*w,b+u*w,c.x)+v*w*(c.y*2.-1.); p=q; s=seg; d=dat; sd=seed; gl_Position=vec4(q.x/res.x*2.-1.,1.-q.y/res.y*2.,0,1); }`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec2 p; flat in vec4 s,d; flat in float ink,sd; uniform float boil; out vec4 o;
      const vec3 INK=vec3(.114,.102,.11);
      vec3 band(float k){ vec3 c[6]=vec3[6](vec3(.62,.38,.27),vec3(.86,.55,.25),vec3(1.,.83,.37),vec3(.98,.95,.85),vec3(.35,.68,.64),vec3(.22,.42,.5)); float x=mod(k,24.)/4.; int i=int(x); return mix(c[i],c[(i+1)%6],smoothstep(.0,1.,fract(x))); }
      void main(){ vec2 a=s.xy,b=s.zw,ba=b-a,pa=p-a; float L=max(length(ba),1e-4),t0=dot(pa,ba)/(L*L),t=clamp(t0,0.,1.),side=(ba.x*pa.y-ba.y*pa.x)/L; float r,dd; vec3 f;
        float hot=floor(d.z/100.),k=d.z-hot*100.;
        if(d.w==1.){ float h=.3*L*pow(max(sin(3.1416*pow(t,.75)),0.),.8)*(1.+.06*sin(t*9.+sd+boil)); dd=max(abs(side)-h,max(-t0,t0-1.)*L); f=mix(vec3(.61,.8,.33),vec3(.45,.68,.25),step(0.,side)); if(abs(side)<L*.018&&t<.8) f=INK; }
        else { r=mix(d.x,d.y,t)*(1.+.07*sin(t*7.+sd+boil)); dd=length(pa-ba*t)-r; f=band(k); vec2 n=(pa-ba*t)/max(r,1e-3); if(dot(n,vec2(.75,.5))>.35) f*=.8; }
        if(hot==1.) f=mix(vec3(.86,.12,.2),f,.12); if(hot==2.) f=mix(vec3(.35,.86,.95),f,.15);
        float A=1.-smoothstep(-.7,.7,dd), O=1.-smoothstep(-.7,.7,dd-ink);
        if(t0<0.&&d.w==0.) O=A;                       // no outline across the joint with the parent
        if(d.w==2.){ A=O=1.-smoothstep(-.7,.7,dd); }  // a branch too small to unfold
        if(O<=.003) discard; vec3 c=mix(INK,f,A/max(O,.001)); o=vec4(c*O,O); }`));
    gl.linkProgram(prog); gl.useProgram(prog); for (const u of ['res', 'boil']) U[u] = gl.getUniformLocation(prog, u);
    vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
    [[0, 4, 0], [1, 4, 16], [2, 1, 32]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, F * 4, o); gl.vertexAttribDivisor(l, 1); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  // ---- camera
  let W = 1, H = 1, dpr = 1, pad = { t: 0, b: 0 }, time = 0, cut = 1.3, root = 0;
  let cam = { x: 0, y: 0, a: 0, s: 100 }, path = [], nodes = [], lgPath = 0, home = 100, follow = true, dive = false, out = false;
  const D = () => Math.min(W, H - pad.t - pad.b), mid = () => [W / 2, pad.t + (H - pad.t - pad.b) / 2];
  const sway = d => calm.matches ? 0 : .016 * Math.sin(time * 1.3 + d * .7);
  const down = (f, m, i, d) => ({ x: f.x + Math.sin(f.a) * f.s, y: f.y - Math.cos(f.a) * f.s, a: f.a + lean(m, i) + sway(d), s: f.s * ratio(m) });
  const up = (f, m, i, d) => { const s = f.s / ratio(m), a = f.a - lean(m, i) - sway(d); return { a, s, x: f.x - Math.sin(a) * s, y: f.y + Math.cos(a) * s }; };
  const frame = () => path.length ? nodes[path.length] : root;
  function enter(i) { const k = Plex.kids(frame()); cam = down(cam, k.length, i, path.length + 1); lgPath -= Math.log10(ratio(k.length)); path.push(i); nodes[path.length] = k[i]; }
  function leave() { const d = path.length, i = path.pop(), m = Plex.kids(frame()).length; cam = up(cam, m, i, d); lgPath += Math.log10(ratio(m)); if (!path.length) lgPath = 0; }
  function rebase() {
    const [cx, cy] = mid();
    for (let g = 0; g < 400; g++) {
      const id = frame(), far = Math.hypot(cam.x - cx, cam.y - cy);
      if (path.length && (cam.s < .7 * D() || far > 3 * reachOf(id) * cam.s + D())) { leave(); continue; }
      if (cam.s < 3 * D()) break;
      const k = Plex.kids(id); let best = -1, bd = 1.1;
      if (dive) best = deepest(k); else k.forEach((c, i) => { const q = down(cam, k.length, i, path.length + 1), e = Math.hypot(q.x - cx, q.y - cy) / (reachOf(c) * q.s); if (e < bd) { bd = e; best = i; } });
      if (best < 0) break; enter(best);
    }
  }
  const deepest = k => { let b = -1, h = -1; k.forEach((c, i) => { if (Plex.high(c) > h) { h = Plex.high(c); b = i; } }); return b; };
  const scale = (f, x, y) => { cam.x = x + (cam.x - x) * f; cam.y = y + (cam.y - y) * f; cam.s *= f; };
  // The nearest place to a screen point where there is still something to zoom into: a twig, or a leaf that isn't huge yet.
  // Searches outwards from the point, closest possible branch first,
  // counting nearly finished branches as further away (more so for a leaf that is already big), so a zoom doesn't end up on a bare tip by accident. Gives its position and the way there from the frame.
  function nearest(x, y) {
    let f = cam, ups = 0, id = frame(); while (ups < path.length && f.s < 8 * D()) { const d = path.length - ups; ups++; id = d > 1 ? nodes[d - 1] : root; f = up(f, Plex.kids(id).length, path[d - 1], d); }
    const twig = D() * .02, all = [], heap = [];
    const add = (f, id, d, p, i) => {
      const leaf = !Plex.kids(id).length; if (leaf && f.s > 1.2 * D()) return;
      const e = { f, id, d, p, i, v: Math.max(0, Math.hypot(f.x - x, f.y - y) - (leaf || f.s < twig ? 0 : reachOf(id) * f.s)) + .5 * D() * Math.max(0, 1 - Plex.lg(id) / 4) + (leaf ? Math.min(2.5 * D(), 8 * f.s) : 0) };
      let c = heap.length; heap.push(e); while (c) { const q = (c - 1) >> 1; if (heap[q].v <= e.v) break; heap[c] = heap[q]; c = q; } heap[c] = e;
    };
    add(f, id, path.length - ups, null, 0);
    for (let g = 0; heap.length && g < 6000; g++) {
      const e = heap[0], z = heap.pop(); if (heap.length) { let c = 0; for (;;) { let q = 2 * c + 1; if (q >= heap.length) break; if (q + 1 < heap.length && heap[q + 1].v < heap[q].v) q++; if (heap[q].v >= z.v) break; heap[c] = heap[q]; c = q; } heap[c] = z; }
      const k = Plex.kids(e.id);
      if (!k.length || e.f.s < twig) { const way = []; for (let q = e; q.p; q = q.p) way.push(q.i); return { x: e.f.x, y: e.f.y, ups, way: way.reverse() }; }
      k.forEach((c, i) => add(down(e.f, k.length, i, e.d + 1), c, e.d + 1, e, i));
    }
    return null;
  }
  // Zooming in keeps a twig near the pointer: close to one it zooms on the pointer itself, further off it leans towards the
  // twig, so there is always more to see. It only stops where the tree itself has ended.
  let ended = false;
  function zoom(f, x, y, raw) {
    if (raw) return scale(f, x, y);
    follow = false; ended = false;
    if (f <= 1) { scale(Math.max(f, path.length ? 0 : home * .15 / cam.s), x, y); return rebase(); }
    const q = nearest(x, y); if (!q) { ended = true; return; }
    const dx = x - q.x, dy = y - q.y, d = Math.hypot(dx, dy), w = Math.min(1, Math.max(0, (d - 30) / 90)), far = d > 1.2 * D();
    if (!far) scale(f, x - dx * w, y - dy * w);
    const pull = far ? .25 : w * (1 - 1 / f) * .7; cam.x += dx * pull; cam.y += dy * pull;
    // move the frame along the way to that twig
    let u = q.ups, i = 0; while (u && path[path.length - u] === q.way[i]) { u--; i++; }
    while (u--) leave(); while (cam.s >= 3 * D() && i < q.way.length) enter(q.way[i++]);
    while (path.length && cam.s < .7 * D()) leave();
  }
  function pan(dx, dy) { ended = false; cam.x += dx; cam.y += dy; follow = false; rebase(); }
  // ---- walking the tree
  const qx = new Float64Array(MAX), qy = new Float64Array(MAX), qa = new Float64Array(MAX), qs = new Float64Array(MAX), qi = new Int32Array(MAX), qd = new Int32Array(MAX), qp = new Int32Array(MAX), qk = new Int32Array(MAX), qh = new Uint8Array(MAX), qj = new Int32Array(MAX);
  let n = 0, base = [], sel = null;
  function push(x, y, a, s, id, d, p, k, h, j) { if (n >= MAX) return; qx[n] = x; qy[n] = y; qa[n] = a; qs[n] = s; qi[n] = id; qd[n] = d; qp[n] = p; qk[n] = k; qh[n] = h; qj[n] = j; n++; }
  // pose, for step animations: {id, stem: 0..1, kids: [{id, m, i, m2, i2, t, k, hot}]}. A kid goes from slot i of m to slot i2 of m2
  // (m = 0 means the root's own place), t along the way, at size k.
  function walk(pose, X0, Y0, X1, Y1, start, small) {
    n = 0; let e = 0;
    if (pose) {
      const f = start, L = pose.stem; push(f.x, f.y, f.a, f.s * Math.max(L, 1e-3), pose.id, 0, -1, 0, 0, -1);
      for (const q of pose.kids) {
        const a1 = q.m ? lean(q.m, q.i) : 0, r1 = q.m ? ratio(q.m) : 1, a2 = q.m2 ? lean(q.m2, q.i2) : 0, r2 = q.m2 ? ratio(q.m2) : 1, t = q.t;
        const l = Math.min(L, (q.m ? 1 - t : 0) + (q.m2 ? t : 0)), s = f.s * r1 ** (1 - t) * r2 ** t * q.k;
        if (s > .05) push(f.x + Math.sin(f.a) * f.s * l, f.y - Math.cos(f.a) * f.s * l, f.a + a1 * (1 - t) + a2 * t + sway(1), s, q.id, 1, 0, q.i2, q.hot ? 1 : 0, -1);
      }
      e = 1;
    } else push(start.x, start.y, start.a, start.s, start.id, start.d, -1, 0, start.h || 0, start.j ?? -1);
    for (; e < n; e++) {
      const s = qs[e]; if (s < small) continue;
      const k = Plex.kids(qi[e]), m = k.length; if (!m) continue;
      const a = qa[e], d = qd[e] + 1, x = qx[e] + Math.sin(a) * s, y = qy[e] - Math.cos(a) * s, r = s * ratio(m), w = sway(d);
      for (let i = 0; i < m; i++) {
        const c = k[i], rr = reachOf(c) * r; if (x + rr < X0 || x - rr > X1 || y + rr < Y0 || y - rr > Y1) continue;
        let h = qh[e], j = -1; if (sel && qj[e] >= 0 && sel[qj[e]] === i) { j = qj[e] + 1; if (j === sel.length) { h = 2; j = -1; } }
        push(x, y, a + lean(m, i) + w, r, c, d, e, i, h, j);
      }
    }
  }
  const boxes = new Map();
  function boxOf(id) {               // rough outline of a whole tree, drawn at size 1
    let b = boxes.get(id); if (b) return b;
    const t = time, sl = sel; sel = null; walk(null, -99, -99, 99, 99, { x: 0, y: 0, a: 0, s: 1, id, d: 0 }, .035);
    b = [-.45, .45, -1, .8]; for (let i = 0; i < n; i++) { const L = Plex.kids(qi[i]).length ? 1 : 1.15, x = qx[i] + Math.sin(qa[i]) * qs[i] * L, y = qy[i] - Math.cos(qa[i]) * qs[i] * L; if (x < b[0]) b[0] = x; if (x > b[1]) b[1] = x; if (y < b[2]) b[2] = y; }
    sel = sl; if (boxes.size > 300) boxes.clear(); boxes.set(id, b); return b;
  }
  function fit(id) { const b = boxOf(id), s = Math.min((W - 40) / (b[1] - b[0]), (H - pad.t - pad.b - 24) / (b[3] - b[2]), D() * .42), [cx, cy] = mid(); return { x: cx - (b[0] + b[1]) / 2 * s, y: cy - (b[2] + b[3]) / 2 * s, a: 0, s }; }
  // ---- one frame
  let slow = 16, boilT = 0;
  function draw(dt, pose, fitId) {
    time += dt; slow += (dt * 1000 - slow) * .05; cut = Math.min(4, Math.max(1.3, cut * (slow > 24 ? 1.01 : .995)));
    const goal = fit(fitId ?? root), [cx, cy] = mid(); home = goal.s;
    if (out) { zoom(Math.exp(-dt * Math.max(3.5, mag() * 1.1)), cx, cy, true); rebase(); if (!path.length && cam.s <= goal.s * 1.3) { out = false; follow = true; } }
    if (follow) { const k = 1 - Math.exp(-dt * 7); cam.x += (goal.x - cam.x) * k; cam.y += (goal.y - cam.y) * k; cam.a += (0 - cam.a) * k; cam.s *= (goal.s / cam.s) ** k; }
    if (dive) {
      let f = cam, id = frame(), d = path.length; for (let g = 0; g < 22 && Plex.kids(id).length; g++) { const k = Plex.kids(id), i = deepest(k); f = down(f, k.length, i, ++d); id = k[i]; }
      if (!Plex.kids(frame()).length && cam.s > .45 * D()) dive = false;
      else { const k = 1 - Math.exp(-dt * 6); cam.x += (cx - f.x) * k; cam.y += (cy - f.y) * k; scale(Math.exp(dt * 1.15), cx, cy); rebase(); }
    }
    // climb to an ancestor big enough that everything on screen hangs from it
    let f = cam, d = path.length; while (d > 0 && f.s < 2000 * D()) { f = up(f, Plex.kids(d > 1 ? nodes[d - 1] : root).length, path[d - 1], d); d--; }
    base = path.slice(0, d); let h = 0, j = -1;
    if (sel) { const l = Math.min(d, sel.length); let same = true; for (let i = 0; i < l && same; i++) same = path[i] === sel[i]; if (same) { if (sel.length <= d) h = 2; else j = d; } }
    const use = pose && !path.length ? pose : null;
    walk(use, -8, -8, W + 8, H + 8, { ...f, id: d ? nodes[d] : root, d, h, j }, cut);
    if (use) base = [];
    let o = 0;
    for (let i = 0; i < n; i++) {
      const s = qs[i], a = qa[i], id = qi[i], m = Plex.kids(id).length, x = qx[i], y = qy[i], leaf = !m, tiny = s < cut && !leaf, L = tiny ? s * .9 : leaf ? s * 1.1 : s, w = s * .1;
      const col = (qd[i] % 24) + qh[i] * 100;
      buf[o] = x * dpr; buf[o + 1] = y * dpr; buf[o + 2] = (x + Math.sin(a) * L) * dpr; buf[o + 3] = (y - Math.cos(a) * L) * dpr;
      buf[o + 4] = (tiny ? s * .75 : w) * dpr; buf[o + 5] = (tiny ? s * .75 : w * Math.max(.6, ratio(m || 1))) * dpr; buf[o + 6] = col; buf[o + 7] = tiny ? 2 : leaf ? 1 : 0; buf[o + 8] = (qd[i] * 2.4 + qk[i] * 1.7) % 6.28; o += F;
    }
    boilT += dt;
    if (gl) { gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(U.res, cv.width, cv.height); gl.uniform1f(U.boil, calm.matches ? 0 : Math.floor(boilT * 5) % 3 * 2.1); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf, 0, o); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); }
    return n;
  }
  const mag = () => Math.log10(cam.s / home) + lgPath;
  function pick(x, y) {              // path of the branch under a point
    let best = -1, bd = 14;
    for (let i = 0; i < n; i++) { const s = qs[i], L = s * (Plex.kids(qi[i]).length ? 1 : 1.1); if (s < 4) continue; const ux = Math.sin(qa[i]), uy = -Math.cos(qa[i]), px = x - qx[i], py = y - qy[i], t = Math.max(0, Math.min(L, px * ux + py * uy)); const d = Math.max(0, Math.hypot(px - ux * t, py - uy * t) - s * .1); if (d <= bd) { bd = d; best = i; } }
    if (best < 0) return null; const p = []; for (let i = best; qp[i] >= 0; i = qp[i]) p.push(qk[i]); return [...base, ...p.reverse()];
  }
  function setRoot(id) {             // keep looking at the same place if the new tree still has it
    if (id === root) return; const keep = []; let x = id; for (const i of path) { const k = Plex.kids(x); if (i >= k.length) break; keep.push(k[i]); x = k[i]; }
    while (path.length > keep.length) leave();
    root = id; keep.forEach((v, i) => nodes[i + 1] = v); lgPath = 0; let y = id; for (const i of path) { const k = Plex.kids(y); lgPath -= Math.log10(ratio(k.length)); y = k[i]; }
  }
  function size(p) { const r = cv.parentElement.getBoundingClientRect(), first = W === 1; const ow = W, oh = H; W = r.width; H = r.height; pad = p; dpr = Math.min(2, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; if (first) cam = fit(root); else { cam.x += (W - ow) / 2; cam.y += (H - oh) / 2; } }
  return { nearest, ok: !!gl, draw, zoom, pan, pick, setRoot, size, mid, mag, reachOf,
    remap: f => { root = f(root); reach = []; boxes.clear(); let y = root; path.forEach((i, d) => { y = Plex.kids(y)[i]; nodes[d + 1] = y; }); },
    select: p => { sel = p; }, home: () => { dive = false; if (path.length || cam.s > home * 1.5) out = true; else follow = true; }, snap: () => { path = []; lgPath = 0; dive = out = false; follow = true; cam = fit(root); },
    dive: v => { dive = v; if (v) { follow = out = false; } }, stop: () => { dive = out = false; },
    get root() { return root; }, get ended() { return ended; }, get diving() { return dive; }, get atHome() { return follow && !path.length; }, get depth() { return path.length; }, get rootAt() { return path.length ? null : cam; }, get cut() { return cut; } };
})();
