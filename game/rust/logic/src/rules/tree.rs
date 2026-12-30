//! The player's tree: the repaired Plexydra rule, for trees below w^w (at most two children per knot, second child a leaf).
//!
//! Closed forms used by skip, with p = round + 1 (checked against the real tree rule in the tests):
//!   a plain knot takes p to p + 1;
//!   a w^k with something larger or equal in front of it takes p to f_k(p), where f_0(p) = p + 1, f_k(p) = f_(k-1) applied p times.
use super::{Change, Rule};
use crate::big::{Size, at_most, big, grow, grow_exact, plus_int, plus_size, small};
use crate::fight::Limits;
use crate::{Big, Result};

/// Bigger trees still work, but proving who wins takes seconds.
const MOST_POWERS: usize = 100;

/// The tree's ordinal is ... + w^2*c[2] + w*c[1] + c[0], with no zero on the end. An empty c is a bare leaf, which is still
/// alive and dies on the next hit. whole[i] <= c[i] counts the w^i pieces that no hit has ever opened; the rest is the
/// cracked part, always the smallest end of the tree. whole only matters to capped damage.
#[derive(Clone, Debug, PartialEq)]
pub struct Tree { pub c: Vec<Big>, pub whole: Vec<Big> }

/// The real shape, from the root up: runs of single-child knots, with a fork (one branch a bare leaf) between runs.
/// The last run ends in the tip, itself a knot. Total knots = runs + 2 per fork + 1 for the tip.
pub struct Shape { pub runs: Vec<Big>, pub forks: usize }

/// Where a fight too long to play out ended.
#[derive(Clone, Debug, PartialEq)]
pub enum Ended { Crack, Piece { power: usize } }
#[derive(Clone, Debug, PartialEq)]
pub struct Damage { pub state: Tree, pub ended: Ended }

pub(crate) fn trim(mut c: Vec<Big>) -> Vec<Big> {
    while c.last().is_some_and(|x| *x == big(0)) { c.pop(); }
    c
}
fn lowest(c: &[Big]) -> Option<usize> { c.iter().position(|x| *x > big(0)) }

/// p after everything in c has gone, when something stands in front of it
fn behind(c: &[Big], p: Size) -> Size {
    c.iter().enumerate().fold(p, |p, (k, m)| if *m == big(0) { p } else { grow(k as i64, &m.clone().into(), &p) })
}
/// A last w^k with nothing in front of it, k >= 1: p when only a bare leaf is left
fn alone(k: usize, mut p: Size) -> Size {
    for k in (1..k as i64).rev() { p = grow(k, &plus_int(&p, 1), &p); }
    plus_int(&grow(1, &big(1).into(), &p), 1)
}

impl Tree {
    /// Coefficients, smallest power first.
    pub fn new(c: Vec<Big>) -> Result<Self> {
        if c.iter().any(|x| *x < big(0)) { return Err("A tree cannot have a negative number of pieces.".into()); }
        let c = trim(c);
        if c.len() > MOST_POWERS { return Err(format!("Trees stop below w^{MOST_POWERS}.")); }
        let mut whole = c.clone();
        if let Some(x) = whole.first_mut() { *x = big(0); }
        Ok(Tree { c, whole: trim(whole) })
    }
    fn pack(self) -> Self { Tree { c: trim(self.c), whole: trim(self.whole) } }
    /// Remove w^k pieces, cracked ones first.
    fn less(&mut self, k: usize, by: &Big) {
        self.c[k] -= by;
        if let Some(w) = self.whole.get_mut(k) && *w > self.c[k] { w.clone_from(&self.c[k]); }
    }
    /// One literal step in round r (the counter n in the Plexydra Game). Must not be a bare leaf.
    fn step(&mut self, r: &Big) -> Change {
        let k = lowest(&self.c).expect("a tree that isn't a bare leaf");
        self.less(k, &big(1));
        let mut change = Change::Knot;
        if k > 0 {
            let last = lowest(&self.c).is_none();
            self.c[..k].fill(r.clone());         // everything below w^k was empty, so this is all new growth
            if last { self.c[k - 1] = r + if k == 1 { 1 } else { 2 }; }
            change = Change::Sprout { power: k, grew: self.c[..k].to_vec() };
        }
        self.c = trim(std::mem::take(&mut self.c));
        change
    }
    pub fn shape(&self) -> Shape {
        let mut runs = self.c.clone();
        if runs.len() > 1 { *runs.last_mut().expect("not empty") -= 1; }
        if runs.is_empty() { runs.push(big(0)); }
        Shape { forks: runs.len() - 1, runs }
    }
    /// Proven bounds on the hits to kill it from this round on. Trees always have them.
    pub fn lasts(&self, round: &Big) -> Size {
        let p: Big = round + 1;
        let Some(k) = self.c.len().checked_sub(1) else { return Size::Exact(big(1)) };
        let mut c = self.c.clone();
        c[k] -= 1;
        let front = behind(&c, p.clone().into());
        plus_size(&if k > 0 { alone(k, front) } else { plus_int(&front, 1) }, &Size::Exact(big(1) - p))
    }
    /// Capped damage: the tree after winning a fight that took `life` hits, too many to play out exactly. The fight began at
    /// round 1 with this state. Find the piece the fight ended in. Smaller pieces are gone and bigger ones untouched.
    /// That piece takes `max_hits` real hits, from the round the fight reached it, or from `late_round` if that is sooner.
    /// If the fight ended inside the part that was already cracked, that part takes `max_hits` real hits from round 1.
    /// None when the piece can't be determined. Same rule as damage-carryover/capped.py.
    pub fn capped(&self, life: &Size, Limits { max_hits, late_round }: &Limits) -> Option<Damage> {
        let c = &self.c;
        let mut whole: Vec<Big> = (0..c.len()).map(|i| self.whole.get(i).cloned().unwrap_or_default()).collect();
        let need = plus_int(life, 2);
        let mut seen: Vec<Big> = c.iter().zip(&whole).map(|(x, w)| x - w).collect();
        let holds = |seen: &[Big]| at_most(&need, &behind(seen, big(2).into()));
        if lowest(&seen).is_some() && (lowest(&whole).is_none() || holds(&seen)?) {
            let left = Tree { c: c.clone(), whole: trim(whole) }.skip(&big(1), max_hits).0;
            return Some(Damage { state: left.unwrap_or(Tree { c: vec![], whole: vec![] }), ended: Ended::Crack });
        }
        let (mut part, mut p, late) = (seen.clone(), big(2), late_round + 1);
        loop {
            if p < late { p = behind(&part, p.into()).exact().map_or(late.clone(), |q| q.min(late.clone())); }
            let k = lowest(&whole)?;
            whole[k] -= 1;
            part = vec![big(0); c.len()];
            part[k] = big(1);
            seen[k] += 1;
            let left = lowest(&whole).is_some();
            if left && !holds(&seen)? { continue; }
            let round = &p - 1;
            let lasts = if left { grow_exact(k as i64, &big(1), &p, (&p + max_hits).bits() + 1) } else { Tree { c: trim(part.clone()), whole: vec![] }.life(&round) };
            let gone = lasts.is_some_and(|l| l <= max_hits + if left { p } else { big(1) });
            let state = if gone {
                Tree { c: whole.clone(), whole }.pack()
            } else {
                let c = part.iter().zip(&whole).map(|(x, w)| x + w).collect();
                Tree { c, whole }.pack().skip(&round, max_hits).0?
            };
            return Some(Damage { state, ended: Ended::Piece { power: k } });
        }
    }
}
impl Rule for Tree {
    fn hit(&self, round: &Big, _: Option<&Big>) -> Result<(Option<Self>, Change)> {
        if self.c.is_empty() { return Ok((None, Change::Last)); }
        let mut s = self.clone();
        let change = s.step(round);
        Ok((Some(s.pack()), change))
    }
    fn bounds(&self, round: &Big) -> Option<Size> { Some(self.lasts(round)) }
    fn life(&self, round: &Big) -> Option<Big> { self.lasts(round).exact() }
    fn skip(&self, round: &Big, hits: &Big) -> (Option<Self>, Big) {
        let (mut s, one) = (self.clone(), big(1));
        let start: Big = round + 1;
        let (mut p, end) = (start.clone(), &start + hits);
        let max = end.bits();
        while p < end {
            let Some(k) = lowest(&s.c) else { return (None, p + 1 - start) };
            // pieces with something in front of them
            let spare = if k == s.c.len() - 1 { &s.c[k] - 1 } else { s.c[k].clone() };
            if k == 0 {
                let j = s.c[0].clone().min(&end - &p);
                s.less(0, &j);
                p += j;
                s.c = trim(s.c);
                continue;
            } else if k == 1 && spare > big(0) {     // many at once: each one doubles p
                let j = big((&end / &p).bits() as i64 - 1).min(spare);
                if j > big(0) {
                    s.less(1, &j);
                    p <<= small(&j);
                    s.c = trim(s.c);
                    continue;
                }
            } else if spare > big(0) && let Some(q) = grow_exact(k as i64, &one, &p, max) && q <= end {
                s.less(k, &one);
                p = q;
                s.c = trim(s.c);
                continue;
            }
            s.step(&(&p - 1));                       // the hits run out inside this piece: open it with one literal step
            p += 1;
        }
        (Some(s.pack()), hits.clone())
    }
}
