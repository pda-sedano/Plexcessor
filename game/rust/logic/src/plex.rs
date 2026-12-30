//! The repaired Plexydra Game with colours, on shared trees. Same rules as plexydra-sim/engine.js.
//! A tree is a number (its id). Equal trees always get the same id, so a branch that appears a billion times is stored once.
//! A child's id is always smaller than its parent's.
//!
//! Children of knot i are flat[from[i]] .. flat[from[i + 1] - 1]. hue is a knot's own colour (0 green, 1 blue, 2 red, 3 violet,
//! 4 white), tint the highest colour anywhere in its tree, high the knots from here to the deepest tip, lg the log10 of the
//! number of knots.
//!
//! Trees are compared in Jervell's order: colour first, then the number of children, then the children from the right. The
//! core of (((x))) is x, with three wraps: the first knot that isn't a green one with a single child. Every core ever compared
//! is kept in one sorted list, cut into blocks, so nothing is compared twice.
use std::collections::HashMap;

pub const LEAF: usize = 0;
const NONE: usize = usize::MAX;

pub struct Plex {
    pub from: Vec<i32>,
    pub flat: Vec<i32>,
    pub hue: Vec<i32>,
    pub tint: Vec<i32>,
    pub high: Vec<i32>,
    pub lg: Vec<f64>,
    size: Vec<f64>,
    core: Vec<usize>,
    wraps: Vec<i64>,
    index: HashMap<(i32, Box<[i32]>), usize>,
    /// Block ids in order, and the cores in each block.
    order: Vec<usize>,
    blocks: Vec<Vec<usize>>,
    rank: Vec<usize>,
    blk: Vec<usize>,
    pos: Vec<usize>,
    big: Vec<usize>,
    memo: HashMap<usize, usize>,
    memo_n: usize,
}

impl Default for Plex {
    fn default() -> Self {
        let mut p = Plex {
            from: vec![0], flat: vec![], hue: vec![], tint: vec![], high: vec![], lg: vec![], size: vec![], core: vec![], wraps: vec![],
            index: HashMap::new(), order: vec![0], blocks: vec![vec![]], rank: vec![0], blk: vec![], pos: vec![], big: vec![],
            memo: HashMap::new(), memo_n: NONE,
        };
        p.make(&[], 0);
        p
    }
}

impl Plex {
    pub fn kids(&self, t: usize) -> &[i32] {
        &self.flat[self.from[t] as usize..self.from[t + 1] as usize]
    }

    pub fn make(&mut self, c: &[i32], col: i32) -> usize {
        if let Some(&id) = self.index.get(&(col, c.into())) {
            return id;
        }
        let id = self.hue.len();
        self.index.insert((col, c.into()), id);
        let (mut n, mut h, mut top, mut tn) = (1.0, 0, 0.0f64, col);
        for &x in c {
            let x = x as usize;
            n += self.size[x];
            tn = tn.max(self.tint[x]);
            h = h.max(self.high[x] + 1);
            top = top.max(self.lg[x]);
        }
        let s: f64 = c.iter().map(|&x| 10f64.powf(self.lg[x as usize] - top)).sum();
        self.flat.extend_from_slice(c);
        self.from.push(self.flat.len() as i32);
        self.hue.push(col);
        self.tint.push(tn);
        self.high.push(h);
        self.size.push(n);
        let stem = c.len() == 1 && col == 0;
        self.core.push(if stem { self.core[c[0] as usize] } else { id });
        self.wraps.push(if stem { self.wraps[c[0] as usize] + 1 } else { 0 });
        self.lg.push(if n < 1e15 { n.log10() } else { top + s.log10() });
        self.blk.push(NONE);
        self.pos.push(0);
        self.big.push(0);
        id
    }

    fn place(&self, x: usize, y: usize) -> i64 {
        if self.blk[x] == self.blk[y] {
            self.pos[x] as i64 - self.pos[y] as i64
        } else {
            self.rank[self.blk[x]] as i64 - self.rank[self.blk[y]] as i64
        }
    }

    fn known(&self, a: usize, b: usize) -> i64 {
        let (x, y) = (self.core[a], self.core[b]);
        if x == y { self.wraps[a] - self.wraps[b] } else if x == LEAF { -1 } else if y == LEAF { 1 } else { self.place(x, y) }
    }

    fn below(&self, mut y: usize, x: usize, low: usize) -> bool {
        let a = self.kids(x);
        loop {
            if y == LEAF || y == low || (low != LEAF && self.place(y, low) < 0) {
                return true;
            }
            let b = self.kids(y);
            let mut lex = (self.hue[y] - self.hue[x]) as i64;
            if lex == 0 {
                lex = b.len() as i64 - a.len() as i64;
            }
            if lex == 0 {
                // two different knots of the same colour and width differ somewhere
                let i = (0..a.len()).rev().find(|&i| a[i] != b[i]).expect("equal trees share one id");
                lex = self.known(b[i] as usize, a[i] as usize);
            }
            if lex > 0 {
                return false;
            }
            y = self.big[y];
        }
    }

    fn put(&mut self, x: usize) {
        let mut m = LEAF;
        for &c in self.kids(x) {
            if c as usize != m && self.known(c as usize, m) > 0 {
                m = c as usize;
            }
        }
        let mut low = self.core[m];
        self.big[x] = low;
        let raise = |p: &Plex, low: &mut usize, y: usize| if *low == LEAF || p.place(y, *low) > 0 { *low = y };
        let (mut lo, mut hi) = (if low == LEAF { 0 } else { self.rank[self.blk[low]] }, self.order.len() - 1);
        while lo < hi {
            let mid = (lo + hi).div_ceil(2);
            let y = self.blocks[self.order[mid]][0];
            if self.below(y, x, low) { lo = mid; raise(self, &mut low, y) } else { hi = mid - 1 }
        }
        let b = self.order[lo];
        let (mut i, mut j) = (0, self.blocks[b].len());
        while i < j {
            let mid = (i + j) / 2;
            let y = self.blocks[b][mid];
            if self.below(y, x, low) { i = mid + 1; raise(self, &mut low, y) } else { j = mid }
        }
        self.blocks[b].insert(i, x);
        self.blk[x] = b;
        for k in i..self.blocks[b].len() {
            self.pos[self.blocks[b][k]] = k;
        }
        if self.blocks[b].len() > 400 {
            let rest = self.blocks[b].split_off(200);
            let id = self.blocks.len();
            for (k, &y) in rest.iter().enumerate() {
                self.blk[y] = id;
                self.pos[y] = k;
            }
            self.blocks.push(rest);
            self.rank.push(0);
            self.order.insert(lo + 1, id);
            for k in lo + 1..self.order.len() {
                self.rank[self.order[k]] = k;
            }
        }
    }

    pub fn cmp(&mut self, a: usize, b: usize) -> i64 {
        let mut st = vec![self.core[a], self.core[b]];
        while let Some(&x) = st.last() {
            if x == LEAF || self.blk[x] != NONE {
                st.pop();
                continue;
            }
            let before = st.len();
            for &c in self.kids(x) {
                let y = self.core[c as usize];
                if y != LEAF && self.blk[y] == NONE {
                    st.push(y);
                }
            }
            if st.len() == before {
                self.put(x);
                st.pop();
            }
        }
        self.known(a, b)
    }

    /// One step with counter n. None when a bare leaf is cut: the game is over.
    pub fn step(&mut self, t: usize, n: usize) -> Option<usize> {
        if t == LEAF {
            return None;
        }
        if self.memo_n != n {
            self.memo.clear();
            self.memo_n = n;
        }
        let mut st = vec![t];
        while let Some(&x) = st.last() {
            if self.memo.contains_key(&x) {
                st.pop();
                continue;
            }
            let (c, h) = (self.kids(x).to_vec(), self.hue[x]);
            let to = if c.is_empty() {
                self.make(&vec![0; n + 1], h - 1)
            } else if c.len() == 1 && h == 0 {
                c[0] as usize
            } else {
                let l = if c.len() < 2 { 0 } else { (1..c.len()).find(|&i| c[i] != 0).unwrap_or(c.len() - 1) };
                let before = st.len();
                for y in [c[l] as usize, c[0] as usize] {
                    if y != LEAF && !self.memo.contains_key(&y) {
                        st.push(y);
                    }
                }
                if st.len() > before {
                    continue;
                }
                let first = c[0] as usize;
                if c.len() == 1 {
                    let inner = if first == LEAF { vec![] } else { vec![self.memo[&first] as i32] };
                    let mut y = self.make(&inner, h);
                    if self.cmp(first, y) > 0 {
                        y = first;
                    }
                    self.make(&vec![y as i32; n + 1], h - 1)
                } else {
                    self.build(&c, h, l, n)
                }
            };
            self.memo.insert(x, to);
            st.pop();
        }
        Some(self.memo[&t])
    }

    fn build(&mut self, c: &[i32], h: i32, l: usize, n: usize) -> usize {
        let mut right = if c[l] == 0 { vec![] } else { vec![self.memo[&(c[l] as usize)] as i32] };
        right.extend_from_slice(&c[l + 1..]);
        let first = c[0] as usize;
        let mut cur = if first != LEAF {
            let mut k = c.to_vec();
            k[0] = self.memo[&first] as i32;
            let cur = self.make(&k, h);
            if self.cmp(first, cur) > 0 { first } else { cur }
        } else {
            self.make(&[vec![c[l]; l], right.clone()].concat(), h)
        };
        for _ in 0..n {
            cur = self.make(&[vec![cur as i32; l], right.clone()].concat(), h);
        }
        cur
    }

    /// 0 for a leaf, brackets for children, a colour letter in front, such as b0 or r(0). None if it isn't one tree.
    pub fn parse(&mut self, s: &str) -> Option<usize> {
        let (mut st, mut cols, mut col) = (vec![vec![]], vec![], 0);
        for ch in s.chars() {
            match ch {
                ' ' => {}
                '0' => { let id = self.make(&[], col) as i32; st.last_mut()?.push(id); col = 0; }
                '(' => { st.push(vec![]); cols.push(col); col = 0; }
                ')' => { let c = st.pop()?; let id = self.make(&c, cols.pop()?) as i32; st.last_mut()?.push(id); }
                _ => col = "gbrvw".find(ch)? as i32,
            }
        }
        if st.len() == 1 && st[0].len() == 1 { Some(st[0][0] as usize) } else { None }
    }
}
