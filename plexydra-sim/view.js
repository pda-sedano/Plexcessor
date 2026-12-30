// Drawing. The tree is never unfolded in memory: each frame walks the shared tree from just above the camera and stops at
// branches off screen or smaller than about a pixel. The camera is stored relative to the knot it is looking at ("frame"),
// not the root, so numbers stay small however deep you go.
// How a label looks. 0 to 4 are the five colours; each label after that has one more eyeball and the next colour in the cycle.
// Change this one line to number them differently.
const badge = label => ({ hue: label % 5, eyes: Math.max(0, label - 4) });
const View = (() => {
  const cv = document.getElementById('gl'), gl = cv.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const MAX = 60000, EYES = 30000, F = 9, buf = new Float32Array((MAX + EYES) * F);
  const R = [0, .84, .66, .57, .5, .45, .41, .38, .35, .33, .31, .3, .29], SPREAD = [0, 0, .62, .95, 1.15, 1.25, 1.32, 1.36, 1.4];
  const ratio = m => R[m] || Math.max(.12, 3.4 / m);
  // a knot can have thousands of children. Draw only as many as there is room for; the rest appear as you zoom in.
  const stride = (m, s) => { let j = 1; if (m > 12) while (m / j > Math.max(6, s * .5)) j *= 2; return j; };
  const lean = (m, i) => m === 1 ? .17 : (i / (m - 1) * 2 - 1) * (SPREAD[m] || 1.42) + .05;
  // how far a branch can reach from its base, in its own units
  let reach = []; const reachOf = id => { for (let i = reach.length; i <= id; i++) { const k = Plex.kids(i); let m = 0; for (const c of k) if (reach[c] > m) m = reach[c]; reach.push(k.length ? 1.1 + ratio(k.length) * m : 1.25); } return reach[id]; };
  // ---- WebGL: one stretched square per branch, outlined in the shader
  // An eyeball: white, iris, pupil and a glint. It looks at the pointer and now and then it blinks. The realistic one is
  // rounder and wetter, with fibres in the iris and a few veins.
  const EYE = `uniform vec2 gaze; uniform float now;
      vec4 eye(vec2 p,vec2 c,float r,vec3 skin,float sd,bool wet){
        vec2 q=(p-c)/r,l=gaze-c; float m=length(q),aa=.9/r,A=1.-smoothstep(1.-aa,1.+aa*.4,m); vec2 g=l/(length(l)+3.*r+1.)*.42; vec2 e=q-g; float k=length(e),h=fract(sd*7.31);
        vec3 iris=h<.25?vec3(.93,.6,.12):h<.5?vec3(.2,.62,.75):h<.75?vec3(.5,.72,.2):vec3(.62,.38,.2);
        float an=atan(e.y,e.x); vec3 f=wet?mix(vec3(.97,.95,.92),vec3(.72,.55,.5),smoothstep(.45,1.,m)):vec3(1.);
        if(wet){ float v=abs(sin(an*5.+sd+sin(m*9.+sd)*.5)); f=mix(f,vec3(.75,.2,.17),smoothstep(.07,0.,v)*smoothstep(.55,.95,m)*.6); iris*=.65+.6*abs(sin(an*17.+sin(an*7.+sd)*2.))*smoothstep(.2,.5,k)+.25*smoothstep(.5,.25,k); }
        f=mix(iris*(wet?1.:1.),f,smoothstep(.5-aa,.5+aa,k)); if(wet) f*=1.-.55*smoothstep(.09,0.,abs(k-.5)); else f=mix(vec3(.114,.102,.11),f,smoothstep(.02,.02+aa,abs(k-.5)));
        f=mix(vec3(.04,.03,.04),f,smoothstep(.25-aa,.25+aa,k)); f=mix(vec3(1.),f,smoothstep(.1-aa,.1+aa,length(e-vec2(-.16,-.18))));
        float ph=fract(now*(.09+.06*h)+h*5.),shut=smoothstep(0.,.008,ph)*(1.-smoothstep(.012,.024,ph)),lid=-1.+2.*shut-.25*(q.x*q.x)*(1.-shut);
        if(shut>0.&&q.y<lid) f=mix(vec3(.12,.07,.06),skin*(wet?.95:.85),smoothstep(.05,.05+aa,abs(q.y-.42+.45*q.x*q.x))); if(wet) f*=1.-.35*smoothstep(.1,1.,dot(q,vec2(.6,.7)));
        f=mix(wet?vec3(.16,.09,.06):vec3(.114,.102,.11),f,1.-smoothstep(.86-aa,.9,m)); return vec4(f*A,A); }`;
  const VERT = `#version 300 es
      layout(location=0) in vec4 seg; layout(location=1) in vec4 dat; layout(location=2) in float seed;
      uniform vec2 res; uniform float thin; out vec2 p; flat out vec4 s, d; flat out float ink, sd;
      void main(){ vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1)); vec2 a=seg.xy,b=seg.zw,u=b-a; float L=max(length(u),1e-4); u/=L; vec2 v=vec2(-u.y,u.x);
        ink=thin>0.?thin:clamp(dat.x*.2+.35,.5,6.); if(dat.w==3.) ink=0.; else if(dat.z>=512.) ink=max(ink*1.3,2.5); float w=(dat.w==1.?L*.36:max(dat.x,dat.y)*1.05)+ink+1.5;
        vec2 q=mix(a-u*w,b+u*w,c.x)+v*w*(c.y*2.-1.); if(dat.w>=4.) q=c*res; p=q; s=seg; d=dat; sd=seed; gl_Position=vec4(q.x/res.x*2.-1.,1.-q.y/res.y*2.,0,1); }`;
  const INKED = `#version 300 es
      precision highp float; in vec2 p; flat in vec4 s,d; flat in float ink,sd; uniform float boil; out vec4 o; ${EYE}
      const vec3 DYE[5]=vec3[5](vec3(.61,.8,.33),vec3(.2,.46,.98),vec3(.88,.16,.17),vec3(.6,.33,.88),vec3(.97,.97,1.));
      vec3 band(float k){ vec3 c[6]=vec3[6](vec3(.62,.38,.27),vec3(.86,.55,.25),vec3(1.,.83,.37),vec3(.98,.95,.85),vec3(.66,.66,.36),vec3(.42,.4,.24)); float x=mod(k,24.)/4.; int i=int(x); return mix(c[i],c[(i+1)%6],smoothstep(.0,1.,fract(x))); }
      void main(){ vec2 a=s.xy,b=s.zw,ba=b-a,pa=p-a; float L=max(length(ba),1e-4),t0=dot(pa,ba)/(L*L),t=clamp(t0,0.,1.),side=(ba.x*pa.y-ba.y*pa.x)/L; float r,dd; vec3 f,INK=vec3(.114,.102,.11);
        float flag=floor(d.z/256.),z=d.z-flag*256.; int hue=int(floor(z/32.)); float k=z-float(hue)*32.;
        if(d.w==3.){ o=eye(p,(a+b)*.5,L,DYE[hue],sd,false); if(o.a<.004) discard; return; }
        // far inside one branch or leaf, which then fills the screen
        if(d.w>=4.){ f=d.w==5.?DYE[hue]*mix(1.,.8,step(0.,s.y)):hue>0?DYE[hue]:band(k); vec2 n=vec2(-s.w,s.z)*s.y; if(d.w==4.&&dot(n,vec2(.75,.5))>.35) f*=.8; o=vec4(f,1.); return; }
        if(d.w==1.){ float h=.3*L*pow(max(sin(3.1416*pow(t,.75)),0.),.8)*(1.+.06*sin(t*9.+sd+boil)); dd=max(abs(side)-h,max(-t0,t0-1.)*L); f=DYE[hue]*mix(1.,.8,step(0.,side)); if(abs(side)<L*.018&&t<.8) f=INK; }
        else { r=mix(d.x,d.y,t)*(1.+.07*sin(t*7.+sd+boil)); dd=length(pa-ba*t)-r; f=hue>0?DYE[hue]:band(k); vec2 n=(pa-ba*t)/max(r,1e-3); if(dot(n,vec2(.75,.5))>.35) f*=.8; }
        if(flag==1.){ f=mix(f,vec3(1.,.27,.6),.6); INK=vec3(.5,0.,.22); } if(flag==2.) INK=vec3(1.);
        float A=1.-smoothstep(-.7,.7,dd), O=1.-smoothstep(-.7,.7,dd-ink);
        if(t0<0.&&d.w==0.) O=A;                       // no outline across the joint with the parent
        if(d.w==2.){ A=O=1.-smoothstep(-.7,.7,dd); }  // a branch too small to unfold
        if(O<=.003) discard; vec3 c=mix(INK,f,A/max(O,.001)); o=vec4(c*O,O); }`;
  let real = false; const progs = {};
  function program(name) {
    let g = progs[name];
    if (!g) {
      const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src.trim()); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, name === 'real' ? RealLook.shader(EYE) : INKED)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      if (name === 'real') RealLook.texture(gl);
      g = progs[name] = { p }; for (const u of ['res', 'boil', 'thin', 'gaze', 'now']) g[u] = gl.getUniformLocation(p, u);
    }
    gl.useProgram(g.p); return g;
  }
  if (gl) {
    program('ink'); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
    [[0, 4, 0], [1, 4, 16], [2, 1, 32]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, F * 4, o); gl.vertexAttribDivisor(l, 1); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  // ---- where the eyes go, in units of the branch's own size, for any number of them
  // Stem: a line from near the tip down to FOOT, each eye SHRINK times the one above. The line looks the same at every
  // depth, so the camera can go down it like into a child: "way -1" skips HOP eyes and keeps the numbers small.
  const SHRINK = .87, LINE = .82, FOOT = .08, HOP = 16, HOPS = SHRINK ** HOP, stemEye = k => ({ t: FOOT + LINE * SHRINK ** k * (1 + SHRINK) / 2, r: LINE * SHRINK ** k * (1 - SHRINK) / 2 });
  const stemAt = t => t <= FOOT ? Infinity : Math.floor(Math.log((t - FOOT) / LINE) / Math.log(SHRINK));
  // Leaf: one big eye, then rings around it, each thinner than the last, closing in on radius RIM.
  const HEART = .473, FIRST = .12, RIM = .275, THIN = .66, RINGS = [{ from: 0, n: 1, at: 0, r: FIRST }];
  for (let j = 1, n = 1; n <= Plex.TOP; j++) { const w = (RIM - FIRST) * THIN ** (j - 1) * (1 - THIN), at = RIM - (RIM - FIRST) * THIN ** j - w / 2, m = Math.floor(2 * Math.PI * at / (w * 1.03)); RINGS.push({ from: n, n: m, at, r: w / 2 }); n += m; }
  const ringEyes = (j, e) => Math.max(0, Math.min(RINGS[j].n, e - RINGS[j].from)), ringAngle = (j, n, i) => (i / n) * 2 * Math.PI + (j % 2 ? 0 : Math.PI / n);
  const TAU = 2 * Math.PI;
  // ---- camera
  let W = 1, H = 1, dpr = 1, pad = { t: 0, b: 0 }, time = 0, cut = 1.3, root = 0;
  let cam = { x: 0, y: 0, a: 0, s: 100 }, path = [], nodes = [], lgPath = 0, home = 100, follow = true, dive = false, out = false;
  const D = () => Math.min(W, H - pad.t - pad.b), mid = () => [W / 2, pad.t + (H - pad.t - pad.b) / 2];
  const sway = d => calm.matches ? 0 : .016 * Math.sin(time * 1.3 + d * .7);
  const hop = f => ({ x: f.x + Math.sin(f.a) * f.s * FOOT * (1 - HOPS), y: f.y - Math.cos(f.a) * f.s * FOOT * (1 - HOPS), a: f.a, s: f.s * HOPS });
  const down = (f, m, i, d) => i < 0 ? hop(f) : ({ x: f.x + Math.sin(f.a) * f.s, y: f.y - Math.cos(f.a) * f.s, a: f.a + lean(m, i) + sway(d), s: f.s * ratio(m) });
  const up = (f, m, i, d) => { if (i < 0) { const s = f.s / HOPS, g = s * FOOT * (1 - HOPS); return { a: f.a, s, x: f.x - Math.sin(f.a) * g, y: f.y + Math.cos(f.a) * g }; } const s = f.s / ratio(m), a = f.a - lean(m, i) - sway(d); return { a, s, x: f.x - Math.sin(a) * s, y: f.y + Math.cos(a) * s }; };
  const part = (m, i) => i < 0 ? HOPS : ratio(m), hopping = d => d > 0 && path[d - 1] < 0;
  let hops = 0;                      // how many of the last steps in path are hops
  const frame = () => path.length ? nodes[path.length] : root;
  function enter(i) { const k = Plex.kids(frame()); cam = down(cam, k.length, i, path.length + 1); lgPath -= Math.log10(part(k.length, i)); const id = i < 0 ? frame() : k[i]; if (i < 0) hops++; path.push(i); nodes[path.length] = id; }
  function leave() { const d = path.length, i = path.pop(), m = Plex.kids(frame()).length; cam = up(cam, m, i, d); lgPath += Math.log10(part(m, i)); if (i < 0) hops--; if (!path.length) lgPath = 0; }
  function rebase() {
    const [cx, cy] = mid();
    for (let g = 0; g < 400; g++) {
      const id = frame(), far = Math.hypot(cam.x - cx, cam.y - cy);
      if (path.length && (cam.s < .7 * D() || far > 3 * reachOf(id) * cam.s + D())) { leave(); continue; }
      if (cam.s < 3 * D()) break;
      if (onEyes(cam, id, cx, cy) || hops) {
        const [t, o] = inside(cam, cx, cy); if (!dive && Plex.kids(id).length && badge(Plex.hue(id)).eyes > (hops + 1) * HOP + 4 && Math.hypot(t - FOOT, o) < LINE * HOPS * 1.5) { enter(-1); continue; }
        if (!dive) break;
      }
      const k = Plex.kids(id); let best = -1, bd = 1.1;
      if (dive) best = deepest(k); else k.forEach((c, i) => { const q = down(cam, k.length, i, path.length + 1), e = Math.hypot(q.x - cx, q.y - cy) / (reachOf(c) * q.s); if (e < bd) { bd = e; best = i; } });
      if (best < 0) break; enter(best);
    }
  }
  const deepest = k => { let b = -1, h = -1; k.forEach((c, i) => { if (Plex.high(c) > h) { h = Plex.high(c); b = i; } }); return b; };
  const scale = (f, x, y) => { cam.x = x + (cam.x - x) * f; cam.y = y + (cam.y - y) * f; cam.s *= f; };
  // the point in a branch's own terms: along it, and to its right
  const inside = (f, x, y) => { const u = Math.sin(f.a), v = -Math.cos(f.a), px = (x - f.x) / f.s, py = (y - f.y) / f.s; return [px * u + py * v, -px * v + py * u]; };
  const onEyes = (f, id, x, y) => { if (!badge(Plex.hue(id)).eyes) return false; const [t, o] = inside(f, x, y); return Plex.kids(id).length ? t > 0 && t < 1 && Math.abs(o) < .1 : Math.hypot(t - HEART, o) < RIM; };
  // the eye closest to a point that isn't huge yet, or null if there are no more. It gives a spot a little further along the
  // line or rings, where they close in, so zooming there keeps new ones coming instead of running past them.
  function smallEye(f, id, x, y, skip) {
    const e = badge(Plex.hue(id)).eyes - skip; if (e <= 0) return null; const [t, o] = inside(f, x, y), big = .5 * D() / f.s; let T, O = 0, k = 0, size, left;      // left: how many more powers of ten the eyes go on for
    if (Plex.kids(id).length) {
      k = Math.max(-skip, Math.min(e - 1, stemAt(t)), Math.ceil(Math.log(big / (LINE * (1 - SHRINK))) / Math.log(SHRINK))); if (k >= e) return null; T = stemEye(Math.min(e - 1, k + 14)).t; size = stemEye(k).r * 2; left = (k - e) * Math.log10(SHRINK);
    } else {
      const d = Math.hypot(t - HEART, o); let j = d < FIRST ? 0 : d >= RIM ? RINGS.length - 1 : Math.min(RINGS.length - 1, Math.ceil(Math.log((RIM - d) / (RIM - FIRST)) / Math.log(THIN)));
      while (j > 0 && RINGS[j].from >= e) j--; while (j < RINGS.length && RINGS[j].r * 2 > big) j++; if (j >= RINGS.length || RINGS[j].from >= e) return null; size = RINGS[j].r * 2; left = 0; for (let g = j; RINGS[g + 1]?.from < e; g++) left -= Math.log10(THIN); for (let g = 0; g < 3 && RINGS[j + 1]?.from < e; g++) j++;
      const n = ringEyes(j, e), i = Math.round((Math.atan2(o, t - HEART) - ringAngle(j, n, 0)) / TAU * n), w = ringAngle(j, n, i); T = HEART + Math.cos(w) * RINGS[j].at; O = Math.sin(w) * RINGS[j].at;
    }
    const u = Math.sin(f.a), v = -Math.cos(f.a); return { x: f.x + (u * T - v * O) * f.s, y: f.y + (v * T + u * O) * f.s, size, left, hops: Plex.kids(id).length ? Math.max(0, Math.min(40, Math.floor((k - 4) / HOP))) : 0 };
  }
  // The nearest place to a screen point where there is still something to zoom into: a twig, an eye, or a leaf that isn't huge yet.
  // Searches outwards from the point, closest possible branch first,
  // counting nearly finished branches as further away (more so for a leaf that is already big), so a zoom doesn't end up on a bare tip by accident. Gives its position and the way there from the frame.
  function nearest(x, y, wide = 8) {
    let f = cam, ups = 0, id = frame(); while (ups < path.length && f.s < wide * D()) { const d = path.length - ups; ups++; id = d > 1 ? nodes[d - 1] : root; f = up(f, Plex.kids(id).length, path[d - 1], d); }
    const twig = D() * .02, heap = [], skip = Math.max(0, hops - ups) * HOP;
    const add = (f, id, d, p, i) => {
      const leaf = !Plex.kids(id).length, eye = f.s > twig * 4 && smallEye(f, id, x, y, p ? 0 : skip);
      if (eye) sift({ f, id, d, p, i, eye, v: Math.hypot(eye.x - x, eye.y - y) + 40 + Math.max(0, 1 - eye.left / 4) * (.3 * D() + Math.min(2.5 * D(), 6 * Math.max(0, eye.size * f.s - .25 * D()))) });
      if ((!p && skip) || (leaf && f.s > 1.2 * D())) return;
      sift( { f, id, d, p, i, v: Math.max(0, Math.hypot(f.x - x, f.y - y) - (leaf || f.s < twig ? 0 : reachOf(id) * f.s)) + .5 * D() * Math.max(0, 1 - Plex.lg(id) / 4) + (leaf ? Math.min(2.5 * D(), 8 * f.s) : 0) });
    };
    const sift = e => {
      let c = heap.length; heap.push(e); while (c) { const q = (c - 1) >> 1; if (heap[q].v <= e.v) break; heap[c] = heap[q]; c = q; } heap[c] = e;
    };
    add(f, id, path.length - ups, null, 0);
    for (let g = 0; heap.length && g < 6000; g++) {
      const e = heap[0], z = heap.pop(); if (heap.length) { let c = 0; for (;;) { let q = 2 * c + 1; if (q >= heap.length) break; if (q + 1 < heap.length && heap[q + 1].v < heap[q].v) q++; if (heap[q].v >= z.v) break; heap[c] = heap[q]; c = q; } heap[c] = z; }
      const k = Plex.kids(e.id);
      if (e.eye || !k.length || e.f.s < twig) { const way = []; for (let q = e; q.p; q = q.p) way.push(q.i); way.reverse(); for (let q = e.eye?.hops; q > 0; q--) way.push(-1);
        return { x: (e.eye || e.f).x, y: (e.eye || e.f).y, ups, way }; }
      for (let i = 0, j = stride(k.length, e.f.s); i < k.length; i += j) add(down(e.f, k.length, i, e.d + 1), k[i], e.d + 1, e, i);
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
    const q = nearest(x, y) || nearest(x, y, 100) || nearest(x, y, 1e4); if (!q) { ended = true; return; }
    const dx = x - q.x, dy = y - q.y, d = Math.hypot(dx, dy), w = Math.min(1, Math.max(0, (d - 30) / 90)), far = d > 1.2 * D();
    if (!far) scale(f, x - dx * w, y - dy * w);
    const pull = far ? (d > 6 * D() ? .6 : .25) : w * (1 - 1 / f) * .7; cam.x += dx * pull; cam.y += dy * pull;
    // move the frame along the way to that twig
    let u = q.ups, i = 0; while (u && path[path.length - u] === q.way[i]) { u--; i++; }
    while (u--) leave(); while (cam.s >= 3 * D() && i < q.way.length) enter(q.way[i++]);
    while (path.length && cam.s < .7 * D()) leave();
  }
  function pan(dx, dy) { ended = false; cam.x += dx; cam.y += dy; follow = false; rebase(); }
  // ---- walking the tree
  const qx = new Float64Array(MAX), qy = new Float64Array(MAX), qa = new Float64Array(MAX), qs = new Float64Array(MAX), qi = new Int32Array(MAX), qd = new Int32Array(MAX), qp = new Int32Array(MAX), qk = new Int32Array(MAX), qh = new Uint8Array(MAX), qc = new Uint8Array(MAX), qj = new Int32Array(MAX);
  let n = 0, base = [], sel = null;
  function push(x, y, a, s, id, d, p, k, h, j) { if (n >= MAX) return; qx[n] = x; qy[n] = y; qa[n] = a; qs[n] = s; qi[n] = id; qd[n] = d; qp[n] = p; qk[n] = k; qh[n] = h; qj[n] = j; qc[n] = 0; n++; }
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
    } else push(start.x, start.y, start.a, start.s, start.id, start.d, -1, 0, start.h || 0, start.j ?? -1), qc[0] = start.cam ? 1 : 0;
    for (; e < n && n < MAX; e++) {
      const s = qs[e]; if (s < small) continue;
      const k = Plex.kids(qi[e]), m = k.length; if (!m) continue;
      const a = qa[e], d = qd[e] + 1, x = qx[e] + Math.sin(a) * s, y = qy[e] - Math.cos(a) * s, r = s * ratio(m), w = sway(d);
      const jump = stride(m, s), inside = qc[e] ? path[d - 1] ?? -1 : -1;
      for (let i = jump > 1 && inside >= 0 && inside % jump ? -1 : 0; i < m; i = i < 0 ? 0 : i + jump) {
        const v = i, u = v < 0 ? inside : v, c = k[u], rr = reachOf(c) * r; if (x + rr < X0 || x - rr > X1 || y + rr < Y0 || y - rr > Y1) continue;
        let h = qh[e], j = -1; if (sel && qj[e] >= 0 && sel[qj[e]] === u) { j = qj[e] + 1; if (j === sel.length) { h = 2; j = -1; } }
        push(x, y, a + lean(m, u) + w, r, c, d, e, u, h, j); if (u === inside && n) qc[n - 1] = 1;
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
  let slow = 16, boilT = 0, bad = 0, soft = 1;
  function sharpen() { dpr = Math.min(2, devicePixelRatio || 1) * (real ? soft : 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  function draw(dt, pose, fitId) {
    time += dt; slow += (dt * 1000 - slow) * .05; cut = Math.min(4, Math.max(1.3, cut * (slow > 24 ? 1.01 : .995)));
    const goal = fit(fitId ?? root), [cx, cy] = mid(); home = goal.s;
    if (out) { zoom(Math.exp(-Math.min(300, dt * Math.max(3.5, mag() * 1.1))), cx, cy, true); rebase(); if (!path.length && cam.s <= goal.s * 1.3) { out = false; follow = true; } }
    if (follow) { const k = 1 - Math.exp(-dt * 7); cam.x += (goal.x - cam.x) * k; cam.y += (goal.y - cam.y) * k; cam.a += (0 - cam.a) * k; cam.s *= (goal.s / cam.s) ** k; }
    if (dive) {
      let f = cam, id = frame(), d = path.length; for (let g = 0; g < 22 && Plex.kids(id).length; g++) { const k = Plex.kids(id), i = deepest(k); f = down(f, k.length, i, ++d); id = k[i]; }
      if (!Plex.kids(frame()).length && cam.s > .45 * D()) dive = false;
      else { const k = 1 - Math.exp(-dt * 6); cam.x += (cx - f.x) * k; cam.y += (cy - f.y) * k; scale(Math.exp(dt * 1.15), cx, cy); rebase(); }
    }
    // climb to an ancestor big enough that everything on screen hangs from it
    let f = cam, d = path.length; while (d > 0 && f.s < 2000 * D()) { f = up(f, Plex.kids(d > 1 ? nodes[d - 1] : root).length, path[d - 1], d); d--; }
    const skip = Math.max(0, hops - (path.length - d)) * HOP; base = path.slice(0, d).filter(i => i >= 0); let h = 0, j = -1;
    if (sel) { const l = Math.min(d, sel.length); let same = true; for (let i = 0; i < l && same; i++) same = path[i] === sel[i]; if (same) { if (sel.length <= d) h = 2; else j = d; } }
    const use = pose && !path.length ? pose : null;
    if (skip) { n = 0; push(f.x, f.y, f.a, f.s, nodes[d], base.length, -1, 0, h, -1); }      // among the eyes: only this one stem is in view
    else walk(use, -8, -8, W + 8, H + 8, { ...f, id: d ? nodes[d] : root, d, h, j, cam: true }, cut);
    if (use) base = [];
    let o = 0, room = EYES;
    const out1 = (a, b, c, d, e, f, g, h, i) => { buf[o] = a; buf[o + 1] = b; buf[o + 2] = c; buf[o + 3] = d; buf[o + 4] = e; buf[o + 5] = f; buf[o + 6] = g; buf[o + 7] = h; buf[o + 8] = i; o += F; };
    const [mx, my] = [W / 2, H / 2], diag = Math.hypot(W, H) / 2 + 4;
    for (let i = 0; i < n; i++) {
      const s = qs[i], a = qa[i], id = qi[i], m = Plex.kids(id).length, x = qx[i], y = qy[i], leaf = !m, tiny = s < cut && !leaf, L = tiny ? s * .9 : leaf ? s * 1.1 : s, w = s * .1;
      const u = Math.sin(a), v = -Math.cos(a), label = Plex.hue(id), look = badge(tiny ? Plex.tint(id) : label), col = (qd[i] % 24) + 32 * look.hue + 256 * qh[i], seed = (qd[i] * 2.4 + qk[i] * 1.7) % 6.28, narrow = Math.max(.6, ratio(m || 1));
      if (skip) out1(FOOT, 0, u, v, 1, 1, col, 4, seed);
      else if (s > 3000 * D()) {           // too big for the graphics card's numbers: it either fills the screen or isn't on it
        const [t, q] = inside({ x, y, a, s }, mx, my), half = leaf ? .3 : .1 * (1 + (narrow - 1) * t); if (t < 0 || t > 1.05 || Math.abs(q) > half) continue;
        out1(leaf ? t / 1.1 : t, leaf ? q / 1.1 : q / half, u, v, 1, 1, col, leaf ? 5 : 4, seed);
      } else out1(x * dpr, y * dpr, (x + u * L) * dpr, (y + v * L) * dpr, (tiny ? s * .75 : w) * dpr, (tiny ? s * .75 : w * narrow) * dpr, col, tiny ? 2 : leaf ? 1 : 0, seed);
      if (tiny || !look.eyes || s < 9) continue;
      const min = .45 / s, e = look.eyes - skip, [t, q] = inside({ x, y, a, s }, mx, my), far = diag / s, put = (T, O, r, k) => { room--; const X = (x + (u * T - v * O) * s) * dpr, Y = (y + (v * T + u * O) * s) * dpr, R = r * .94 * s * dpr / 2; out1(X - u * R, Y - v * R, X + u * R, Y + v * R, R * 2, R * 2, col % 256, 3, (k * 2.399 + label) % 6.28); };
      if (!leaf) { if (Math.abs(q) < far + .1) for (let k = Math.max(-skip, stemAt(t + far)); k < e && room > 0; k++) { const b = stemEye(k); if (b.r < min || b.t + b.r < t - far) break; put(b.t, 0, b.r, k + skip); } }
      else {
        const T = t - HEART, d = Math.hypot(T, q), mid = Math.atan2(q, T), arc = d > far ? Math.asin(far / d) : Math.PI;
        for (let j = 0; j < RINGS.length && RINGS[j].from < e && RINGS[j].r > min && room > 0; j++) {
          const g = RINGS[j], c = ringEyes(j, e); if (g.at + g.r < d - far) continue; if (g.at - g.r > d + far) break;
          const w = arc + 2 * g.r / Math.max(g.at, .01), all = w >= Math.PI || c < 4, i0 = all ? 0 : Math.floor((mid - w - ringAngle(j, c, 0)) / TAU * c), i1 = all ? c - 1 : Math.ceil((mid + w - ringAngle(j, c, 0)) / TAU * c);
          for (let k = i0; k <= i1 && room > 0; k++) { const w = ringAngle(j, c, k); put(HEART + Math.cos(w) * g.at, Math.sin(w) * g.at, g.r, g.from + (k % c + c) % c); }
        }
      }
    }
    boilT += dt;
    if (gl) {
      const g = program(real ? 'real' : 'ink'); gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform2f(g.res, cv.width, cv.height); gl.uniform1f(g.thin, real ? dpr : 0);
      if (g.boil) gl.uniform1f(g.boil, calm.matches ? 0 : Math.floor(boilT * 5) % 3 * 2.1); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf, 0, o); const z = View.gaze || [W / 2, H]; gl.uniform2f(g.gaze, z[0] * dpr, z[1] * dpr); gl.uniform1f(g.now, calm.matches ? .5 : time % 5000); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, o / F);
    }
    // the realistic look asks more of the graphics card: if it can't keep up, draw at a lower resolution
    if (real && slow > 30 && !View.fixed) { if ((bad += dt) > 1.5 && soft > .5) { soft *= .75; bad = slow = 0; sharpen(); } } else bad = 0;
    return n;
  }
  const mag = () => Math.log10(cam.s / home) + lgPath;
  function pick(x, y) {              // path of the branch under a point
    let best = -1, bd = 14;
    for (let i = 0; i < n; i++) { const s = qs[i], L = s * (Plex.kids(qi[i]).length ? 1 : 1.1); if (s < 4) continue; const ux = Math.sin(qa[i]), uy = -Math.cos(qa[i]), px = x - qx[i], py = y - qy[i], t = Math.max(0, Math.min(L, px * ux + py * uy)); const d = Math.max(0, Math.hypot(px - ux * t, py - uy * t) - s * .1); if (d <= bd) { bd = d; best = i; } }
    if (best < 0) return null; const p = []; for (let i = best; qp[i] >= 0; i = qp[i]) p.push(qk[i]); return [...base, ...p.reverse()];
  }
  function setRoot(id) {             // keep looking at the same place if the new tree still has it
    if (id === root) return; const keep = [], long = path.length; let x = id; let gone = 0; for (const i of path) { if (i < 0) { if (badge(Plex.hue(x)).eyes <= ++gone * HOP + 4) break; keep.push(x); continue; } const k = Plex.kids(x); if (i >= k.length) break; keep.push(k[i]); x = k[i]; }
    while (path.length > keep.length) leave();
    root = id; keep.forEach((v, i) => nodes[i + 1] = v); lgPath = 0; let y = id; for (const i of path) { const k = Plex.kids(y); lgPath -= Math.log10(part(k.length, i)); if (i >= 0) y = k[i]; }
    if (cam.s > 20 * D() && (path.length < long || !badge(Plex.hue(frame())).eyes)) out = true;      // that place is gone: fly back out
  }
  function size(p) { const r = cv.parentElement.getBoundingClientRect(), first = W === 1; const ow = W, oh = H; W = r.width; H = r.height; pad = p; sharpen(); if (first) cam = fit(root); else { cam.x += (W - ow) / 2; cam.y += (H - oh) / 2; } }
  return { nearest, ok: !!gl, draw, zoom, pan, pick, setRoot, size, mid, mag, reachOf,
    remap: f => { root = f(root); reach = []; boxes.clear(); let y = root; path.forEach((i, d) => { if (i >= 0) y = Plex.kids(y)[i]; nodes[d + 1] = y; }); },
    select: p => { sel = p; }, look: v => { if (v) program('real'); real = v; sharpen(); }, home: () => { dive = false; if (path.length || cam.s > home * 1.5) out = true; else follow = true; }, snap: () => { path = []; hops = 0; lgPath = 0; dive = out = false; follow = true; cam = fit(root); },
    dive: v => { dive = v; if (v) { while (hops) leave(); follow = out = false; } }, stop: () => { dive = out = false; },
    get root() { return root; }, get ended() { return ended; }, get diving() { return dive; }, get atHome() { return follow && !path.length; }, get depth() { return path.length - hops; }, get rootAt() { return path.length ? null : cam; }, get cut() { return cut; } };
})();
