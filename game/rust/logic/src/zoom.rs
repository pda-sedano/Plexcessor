//! Where every branch on screen is, at any depth. No drawing: fill() writes plain numbers that Godot draws.
//!
//! The tree is never unfolded: each frame walks the shared tree from just above the camera and stops at branches off screen or
//! smaller than about a pixel, which become dots. The camera is kept relative to the knot it is looking at, not the root, so
//! numbers stay small however deep you go.
//!
//! fill() gives FLOATS numbers a piece: start x, end x, 0, width at start, start y, end y, 0, width at end, colour code, kind,
//! seed, 0. Kind: 0 a branch, 1 a leaf, 2 a dot too small to unfold, 4 the inside of a branch that fills the screen, 5 of a leaf.
use std::cmp::Ordering;
use std::collections::BinaryHeap;

pub const MAX: usize = 60000;
/// Pieces the buffer has room for: a power of two, because the drawing side grows by doubling.
const ROOM: usize = 65536;
pub const FLOATS: usize = 12;
const RATIO: [f64; 13] = [0., 0.84, 0.66, 0.57, 0.5, 0.45, 0.41, 0.38, 0.35, 0.33, 0.31, 0.3, 0.29];
const SPREAD: [f64; 9] = [0., 0., 0.62, 0.95, 1.15, 1.25, 1.32, 1.36, 1.4];

fn ratio(m: usize) -> f64 {
    if m < 13 { RATIO[m] } else { (3.4 / m as f64).max(0.12) }
}
fn lean(m: usize, i: usize) -> f64 {
    if m == 1 { 0.17 } else { (i as f64 / (m - 1) as f64 * 2. - 1.) * SPREAD.get(m).copied().unwrap_or(1.42) + 0.05 }
}
fn stride(m: usize, s: f64) -> usize {
    let mut j = 1;
    if m > 12 {
        while m as f64 / j as f64 > (s * 0.5).max(6.) {
            j *= 2;
        }
    }
    j
}

/// A knot's place: where its branch starts, its angle and its length.
#[derive(Clone, Copy, Default)]
pub struct Place { pub x: f64, pub y: f64, pub a: f64, pub s: f64 }

#[derive(Clone, Copy, Default)]
pub struct Branch { pub at: Place, pub id: i32, pub depth: i32, pub parent: i32, pub slot: i32 }

/// An entry in the search for something to zoom into, nearest first.
struct Near { v: f64, k: usize }
impl PartialEq for Near { fn eq(&self, o: &Self) -> bool { self.cmp(o) == Ordering::Equal } }
impl Eq for Near {}
impl PartialOrd for Near { fn partial_cmp(&self, o: &Self) -> Option<Ordering> { Some(self.cmp(o)) } }
impl Ord for Near { fn cmp(&self, o: &Self) -> Ordering { o.v.total_cmp(&self.v).then(o.k.cmp(&self.k)) } }

#[derive(Default)]
pub struct Zoom {
    from: Vec<i32>,
    flat: Vec<i32>,
    hue: Vec<i32>,
    tint: Vec<i32>,
    high: Vec<i32>,
    reach: Vec<f64>,
    pub deep: Vec<f64>,
    w: f64,
    h: f64,
    dpr: f64,
    time: f64,
    cut: f64,
    pub used: f64,
    pub on: bool,
    pub ended: bool,
    pub diving: bool,
    pub calm: bool,
    pub buffer: Vec<f32>,
    cam: Place,
    path: Vec<i32>,
    nodes: Vec<i32>,
    lg: f64,
    home: f64,
    amp: f64,
    follow: bool,
    out: bool,
    slow: f64,
    pub q: Vec<Branch>,
    pub base: Vec<i32>,
}

impl Zoom {
    pub fn new(from: Vec<i32>, flat: Vec<i32>, hue: Vec<i32>, tint: Vec<i32>, high: Vec<i32>) -> Self {
        let mut z = Zoom { from, flat, hue, tint, high, w: 1., h: 1., dpr: 1., cut: 1.3, used: 1.3, home: 100., amp: 1., slow: 16., nodes: vec![0], ..Default::default() };
        for i in 0..z.hue.len() {
            let (mut far, mut d) = (0f64, 0f64);
            for &c in z.kids(i as i32) {
                far = far.max(z.reach[c as usize]);
                d = d.max(z.deep[c as usize]);
            }
            let m = z.width(i as i32);
            z.reach.push(if m > 0 { 1.1 + ratio(m) * far } else { 1.25 });
            z.deep.push(if m > 0 { d - ratio(m).log10() } else { 0. });
        }
        z.cam.s = 100.;
        z.q.reserve(MAX);
        z.buffer.resize(ROOM * FLOATS, 0.);
        z
    }
    fn kids(&self, t: i32) -> &[i32] { &self.flat[self.from[t as usize] as usize..self.from[t as usize + 1] as usize] }
    fn width(&self, t: i32) -> usize { (self.from[t as usize + 1] - self.from[t as usize]) as usize }
    fn here(&self) -> i32 { self.nodes[self.path.len()] }
    fn d(&self) -> f64 { self.w.min(self.h) }
    fn sway(&self, d: usize) -> f64 { if self.calm { 0. } else { self.amp * 0.016 * (self.time * 1.3 + d as f64 * 0.7).sin() } }
    fn down(&self, f: Place, m: usize, i: usize, d: usize) -> Place {
        let (sin, cos) = f.a.sin_cos();
        Place { x: f.x + sin * f.s, y: f.y - cos * f.s, a: f.a + lean(m, i) + self.sway(d), s: f.s * ratio(m) }
    }
    fn up(&self, f: Place, m: usize, i: usize, d: usize) -> Place {
        let s = f.s / ratio(m);
        let a = f.a - lean(m, i) - self.sway(d);
        Place { x: f.x - a.sin() * s, y: f.y + a.cos() * s, a, s }
    }
    /// One step up from the place of path step d.
    fn climb(&self, f: Place, d: usize) -> Place { self.up(f, self.width(self.nodes[d - 1]), self.path[d - 1] as usize, d) }

    pub fn set_root(&mut self, id: i32) { self.path.clear(); self.nodes = vec![id]; self.lg = 0.; }
    pub fn resize(&mut self, w: f64, h: f64, d: f64) { (self.w, self.h, self.dpr) = (w, h, d); }
    pub fn begin(&mut self) { self.on = true; self.follow = false; self.out = false; self.ended = false; }
    pub fn leave_zoom(&mut self) { self.on = false; self.stop(); self.ended = false; }
    pub fn go_home(&mut self) {
        self.diving = false;
        if !self.path.is_empty() || self.cam.s > self.home * 1.5 { self.out = true; self.follow = false; } else { self.follow = true; }
    }
    pub fn dive(&mut self) { self.diving = true; self.follow = false; self.out = false; }
    pub fn stop(&mut self) { self.diving = false; self.out = false; self.follow = false; }
    pub fn returning(&self) -> bool { self.out || self.follow }
    pub fn depth(&self) -> usize { self.path.len() }
    pub fn mag(&self) -> f64 { (self.cam.s / self.home).log10() + self.lg }

    fn enter(&mut self, i: usize) {
        let id = self.here();
        let m = self.width(id);
        self.path.push(i as i32);
        self.cam = self.down(self.cam, m, i, self.path.len());
        self.lg -= ratio(m).log10();
        self.nodes.push(self.kids(id)[i]);
    }
    fn leave(&mut self) {
        let d = self.path.len();
        self.cam = self.climb(self.cam, d);
        self.path.pop();
        self.nodes.pop();
        self.lg = if d > 1 { self.lg + ratio(self.width(self.here())).log10() } else { 0. };
    }
    fn deepest(&self, id: i32) -> Option<usize> {
        let (mut best, mut h) = (None, -1);
        for (i, &c) in self.kids(id).iter().enumerate() {
            if self.high[c as usize] > h {
                h = self.high[c as usize];
                best = Some(i);
            }
        }
        best
    }
    fn rebase(&mut self) {
        let (cx, cy, dd) = (self.w / 2., self.h / 2., self.d());
        for _ in 0..400 {
            let id = self.here();
            if !self.path.is_empty() && (self.cam.s < 0.7 * dd || (self.cam.x - cx).hypot(self.cam.y - cy) > 3. * self.reach[id as usize] * self.cam.s + dd) {
                self.leave();
                continue;
            }
            if self.cam.s < 3. * dd {
                break;
            }
            let mut best = None;
            if self.diving {
                best = self.deepest(id);
            } else {
                let (mut bd, m) = (1.1, self.width(id));
                for (i, &c) in self.kids(id).iter().enumerate() {
                    let q = self.down(self.cam, m, i, self.path.len() + 1);
                    let e = (q.x - cx).hypot(q.y - cy) / (self.reach[c as usize] * q.s);
                    if e < bd {
                        bd = e;
                        best = Some(i);
                    }
                }
            }
            match best { Some(i) => self.enter(i), None => break }
        }
    }
    fn scale(&mut self, f: f64, x: f64, y: f64) {
        self.cam.x = x + (self.cam.x - x) * f;
        self.cam.y = y + (self.cam.y - y) * f;
        self.cam.s *= f;
    }

    /// The nearest place to a screen point where there is still something to zoom into, how many steps up from the frame
    /// and the way down from there.
    fn nearest(&self, x: f64, y: f64, wide: f64) -> Option<(f64, f64, usize, Vec<usize>)> {
        let dd = self.d();
        let (mut f, mut ups) = (self.cam, 0);
        while ups < self.path.len() && f.s < wide * dd {
            f = self.climb(f, self.path.len() - ups);
            ups += 1;
        }
        let top = self.path.len() - ups;
        let id = self.nodes[top];
        let (twig, most) = (dd * 0.02, self.deep[id as usize].max(1.));
        let mut found: Vec<(Branch, usize)> = vec![];
        let mut heap = BinaryHeap::new();
        let add = |found: &mut Vec<(Branch, usize)>, heap: &mut BinaryHeap<Near>, b: Branch, slot: usize| {
            let (leaf, at) = (self.width(b.id) == 0, b.at);
            if leaf && at.s > 1.2 * dd {
                return;
            }
            let v = ((at.x - x).hypot(at.y - y) - if leaf || at.s < twig { 0. } else { self.reach[b.id as usize] * at.s }).max(0.)
                + 0.6 * dd * (1. - self.deep[b.id as usize] / most).max(0.)
                + if leaf { (8. * at.s).min(2.5 * dd) } else { 0. };
            heap.push(Near { v, k: found.len() });
            found.push((b, slot));
        };
        add(&mut found, &mut heap, Branch { at: f, id, depth: top as i32, parent: -1, slot: 0 }, 0);
        for _ in 0..6000 {
            let e = heap.pop()?.k;
            let b = found[e].0;
            let m = self.width(b.id);
            if m == 0 || b.at.s < twig {
                let (mut way, mut q) = (vec![], e);
                while found[q].0.parent >= 0 {
                    way.push(found[q].1);
                    q = found[q].0.parent as usize;
                }
                way.reverse();
                return Some((b.at.x, b.at.y, ups, way));
            }
            for i in (0..m).step_by(stride(m, b.at.s)) {
                let at = self.down(b.at, m, i, b.depth as usize + 1);
                add(&mut found, &mut heap, Branch { at, id: self.kids(b.id)[i], depth: b.depth + 1, parent: e as i32, slot: 0 }, i);
            }
        }
        None
    }

    pub fn zoom(&mut self, f: f64, x: f64, y: f64) {
        self.follow = false;
        self.ended = false;
        if f <= 1. {
            self.scale(f, x, y);
            self.rebase();
            if self.path.is_empty() && self.cam.s < self.home * 1.2 {
                self.follow = true;
            }
            return;
        }
        let Some((qx, qy, mut u, way)) = self.nearest(x, y, 8.).or_else(|| self.nearest(x, y, 100.)).or_else(|| self.nearest(x, y, 1e4)) else {
            self.ended = true;
            return;
        };
        let dd = self.d();
        let (dx, dy) = (x - qx, y - qy);
        let d = dx.hypot(dy);
        let w = ((d - 30.) / 90.).clamp(0., 1.);
        let far = d > 1.2 * dd;
        if !far {
            self.scale(f, x - dx * w, y - dy * w);
        }
        let pull = if far { if d > 6. * dd { 0.6 } else { 0.25 } } else { w * (1. - 1. / f) * 0.7 };
        self.cam.x += dx * pull;
        self.cam.y += dy * pull;
        let mut i = 0;
        while u > 0 && i < way.len() && self.path[self.path.len() - u] as usize == way[i] {
            u -= 1;
            i += 1;
        }
        for _ in 0..u {
            self.leave();
        }
        while self.cam.s >= 3. * dd && i < way.len() {
            self.enter(way[i]);
            i += 1;
        }
        while !self.path.is_empty() && self.cam.s < 0.7 * dd {
            self.leave();
        }
    }
    pub fn pan(&mut self, dx: f64, dy: f64) {
        self.ended = false;
        self.follow = false;
        self.cam.x += dx;
        self.cam.y += dy;
        self.rebase();
    }
    pub fn surface(&self) -> Option<Place> {
        if self.mag() > 2.2 {
            return None;
        }
        Some((1..=self.path.len()).rev().fold(self.cam, |f, d| self.climb(f, d)))
    }

    pub fn tick(&mut self, dt: f64, goal: Place) -> bool {
        self.time += dt;
        self.slow += (dt * 1000. - self.slow) * 0.05;
        self.cut = (self.cut * if self.slow > 24. { 1.01 } else { 0.995 }).clamp(1.3, 4.);
        self.home = goal.s;
        let (cx, cy) = (self.w / 2., self.h / 2.);
        let near = self.mag() < 1.9;
        self.amp += (if self.on && near { 0. } else { 1. } - self.amp) * (1. - (-dt * 5.).exp());
        if !self.on {
            self.cam = goal;
            return false;
        }
        if self.out {
            self.scale((-(dt * (self.mag() * 1.1).max(3.5)).min(300.)).exp(), cx, cy);
            self.rebase();
            if self.path.is_empty() && self.cam.s <= goal.s * 1.3 {
                self.out = false;
                self.follow = true;
            }
        }
        if self.follow {
            let (k, c) = (1. - (-dt * 7.).exp(), &mut self.cam);
            c.x += (goal.x - c.x) * k;
            c.y += (goal.y - c.y) * k;
            c.a += (goal.a - c.a) * k;
            c.s *= (goal.s / c.s).powf(k);
            if (c.x - goal.x).hypot(c.y - goal.y) < 0.4 && (c.s / goal.s - 1.).abs() < 0.003 {
                self.on = false;
                self.follow = false;
                self.cam = goal;
                return true;
            }
        }
        if self.diving {
            let (mut f, mut id, mut d) = (self.cam, self.here(), self.path.len());
            for _ in 0..22 {
                let Some(i) = self.deepest(id) else { break };
                d += 1;
                f = self.down(f, self.width(id), i, d);
                id = self.kids(id)[i];
            }
            if self.width(self.here()) == 0 && self.cam.s > 0.45 * self.d() {
                self.diving = false;
                self.ended = true;
            } else {
                let k = 1. - (-dt * 6.).exp();
                self.cam.x += (cx - f.x) * k;
                self.cam.y += (cy - f.y) * k;
                self.scale((dt * 1.15).exp(), cx, cy);
                self.rebase();
            }
        }
        if near && let Some(r) = self.surface() {
            let t = (goal.a - r.a) * (1. - (-dt * 6.).exp());
            let (x, y, (sin, cos)) = (self.cam.x - cx, self.cam.y - cy, t.sin_cos());
            self.cam.x = cx + x * cos - y * sin;
            self.cam.y = cy + x * sin + y * cos;
            self.cam.a += t;
        }
        false
    }

    #[allow(clippy::too_many_arguments)]
    fn walk(&mut self, x0: f64, y0: f64, x1: f64, y1: f64, start: Place, id: i32, d0: usize, small: f64, path: &[i32]) {
        let mut q = std::mem::take(&mut self.q);
        q.clear();
        q.push(Branch { at: start, id, depth: d0 as i32, parent: -1, slot: 0 });
        let (mut e, mut cam) = (0, 0);
        'all: while e < q.len() {
            let Branch { at: p, id, depth, .. } = q[e];
            let kids = self.kids(id);
            let m = kids.len();
            if p.s < small || m == 0 {
                e += 1;
                continue;
            }
            let d = depth as usize + 1;
            let (sin, cos) = p.a.sin_cos();
            let (x, y, s, w) = (p.x + sin * p.s, p.y - cos * p.s, p.s * ratio(m), self.sway(d));
            let jump = stride(m, p.s);
            let inside = if e == cam { path.get(d - 1).map(|&i| i as usize) } else { None };
            let extra = inside.filter(|i| i % jump != 0);
            for u in extra.into_iter().chain((0..m).step_by(jump)) {
                let c = kids[u];
                let r = self.reach[c as usize] * s;
                if x + r < x0 || x - r > x1 || y + r < y0 || y - r > y1 {
                    continue;
                }
                if q.len() >= MAX {
                    break 'all;
                }
                if inside == Some(u) {
                    cam = q.len();
                }
                q.push(Branch { at: Place { x, y, a: p.a + lean(m, u) + w, s }, id: c, depth: d as i32, parent: e as i32, slot: u as i32 });
            }
            e += 1;
        }
        self.q = q;
    }

    pub fn outline(&mut self, id: i32) -> [f64; 4] {
        self.walk(-99., -99., 99., 99., Place { s: 1., ..Default::default() }, id, 0, 0.035, &[]);
        let mut b = [-0.45, 0.45, -1.0, 0.8];
        for q in &self.q {
            let l = q.at.s * if self.width(q.id) == 0 { 1.15 } else { 1. };
            let (x, y) = (q.at.x + q.at.a.sin() * l, q.at.y - q.at.a.cos() * l);
            b = [x.min(b[0]), x.max(b[1]), y.min(b[2]), y.max(b[3])];
        }
        b
    }

    pub fn fill(&mut self) -> usize {
        let dd = self.d();
        let (mut f, mut d) = (self.cam, self.path.len());
        while d > 0 && f.s < 2000. * dd {
            f = self.climb(f, d);
            d -= 1;
        }
        self.base = self.path[..d].to_vec();
        let (mut c, path) = (self.cut, self.path.clone());
        loop {
            self.walk(-8., -8., self.w + 8., self.h + 8., f, self.nodes[d], d, c, &path);
            self.used = c;
            if self.q.len() < MAX {
                break;
            }
            c *= 1.35;
        }
        let (mx, my, dpr, mut n) = (self.w / 2., self.h / 2., self.dpr, 0);
        let mut buffer = std::mem::take(&mut self.buffer);
        for q in &self.q {
            let Place { x, y, a, s } = q.at;
            let m = self.width(q.id);
            let leaf = m == 0;
            let tiny = s < self.used && !leaf;
            let l = if tiny { s * 0.9 } else if leaf { s * 1.1 } else { s };
            let w = s * 0.1;
            let (sin, cos) = a.sin_cos();
            let (u, v) = (sin, -cos);
            let narrow = ratio(m.max(1)).max(0.6);
            let code = q.depth % 24 + 32 * if tiny { self.tint[q.id as usize] } else { self.hue[q.id as usize] };
            #[allow(clippy::approx_constant)] // kept as in the first version, so that both draw the same tree
            let seed = (q.depth as f64 * 2.4 + q.slot as f64 * 1.7) % 6.28;
            let (p, kind) = if s > 3000. * dd {
                let (px, py) = ((mx - x) / s, (my - y) / s);
                let (along, side) = (px * u + py * v, -px * v + py * u);
                let half = if leaf { 0.3 } else { 0.1 * (1. + (narrow - 1.) * along) };
                if !(0. ..=1.05).contains(&along) || side.abs() > half {
                    continue;
                }
                let at = if leaf { [along / 1.1, side / 1.1] } else { [along, side / half] };
                ([at[0], at[1], u, v, 1., 1.], if leaf { 5. } else { 4. })
            } else {
                let (r0, r1) = if tiny { (s * 0.75, s * 0.75) } else { (w, w * narrow) };
                ([x * dpr, y * dpr, (x + u * l) * dpr, (y + v * l) * dpr, r0 * dpr, r1 * dpr], if tiny { 2. } else if leaf { 1. } else { 0. })
            };
            buffer[n * FLOATS..][..FLOATS].copy_from_slice(&[
                p[0] as f32, p[2] as f32, 0., p[4] as f32, p[1] as f32, p[3] as f32, 0., p[5] as f32, code as f32, kind, seed as f32, 0.,
            ]);
            n += 1;
        }
        self.buffer = buffer;
        n
    }
}
