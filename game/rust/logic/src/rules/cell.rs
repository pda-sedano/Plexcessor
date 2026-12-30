//! Stages 1 and 2, protozoa. A cell with b arms and k nuclei splits, when hit, into b cells with k-1 nuclei.
//! A cell with no nuclei dies when hit. One cell is hit at a time.
//! Starting from e nuclei, exactly b^e cells with no nuclei appear.
//!
//! Nested: arms may list several layers, outermost first. Only the innermost layer can be hit. When all its cells are dead,
//! the next layer out wakes up as one cell, whose nuclei are the empty cells that died inside it.
//! So arms [10, 10] with 100 nuclei is Googolplex. The monster is dead when the outermost layer has no cells left.
use super::{Change, Rule};
use crate::big::{MAX_BITS, Size, big, plus_int, plus_size, pow_size, small};
use crate::{Big, Result};

const MOST_LAYERS: usize = 100;

#[derive(Clone, Debug, PartialEq)]
pub struct Cell {
    pub arms: Big,
    /// From most nuclei to fewest: how many living cells there are at EACH number of nuclei from hi to lo.
    pub cells: Vec<Group>,
    /// Empty cells of this layer that have died.
    pub freed: Big,
    /// Arms of the sleeping layers, nearest first.
    pub outer: Vec<Big>,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Group { pub hi: Big, pub lo: Big, pub count: Big }

/// Hits to clear one cell with k nuclei.
fn total(b: &Big, k: u32) -> Big { if *b == big(1) { big(k as i64 + 1) } else { (b.pow(k + 1) - 1) / (b - 1) } }

fn put(out: &mut Vec<Group>, hi: Big, lo: Big, count: Big) {
    if hi < lo || count == big(0) { return; }
    if let Some(last) = out.last_mut() && last.count == count && last.lo == &hi + 1 { last.lo = lo; } else { out.push(Group { hi, lo, count }); }
}
/// Add to the number of cells with exactly k nuclei.
fn change(cells: Vec<Group>, k: &Big, by: &Big) -> Vec<Group> {
    let (mut out, mut done) = (vec![], false);
    for Group { hi, lo, count } in cells {
        if !done && *k > hi { put(&mut out, k.clone(), k.clone(), by.clone()); done = true; }
        if *k <= hi && *k >= lo {
            put(&mut out, hi, k + 1, count.clone());
            put(&mut out, k.clone(), k.clone(), &count + by);
            put(&mut out, k - 1, lo, count);
            done = true;
        } else {
            put(&mut out, hi, lo, count);
        }
    }
    if !done { put(&mut out, k.clone(), k.clone(), by.clone()); }
    out
}

/// What one layer has in it: exact hits, and the empty cells it will have freed.
struct Layer { hits: Big, freed: Big }

impl Cell {
    pub fn new(mut arms: Vec<Big>, nuclei: Big) -> Result<Self> {
        if arms.iter().any(|b| *b < big(1)) || nuclei < big(0) { return Err("Every layer needs at least one arm, and nuclei can't be negative.".into()); }
        if arms.len() > MOST_LAYERS { return Err(format!("A cell can have at most {MOST_LAYERS} layers.")); }
        let inner = arms.pop().ok_or("A cell needs at least one layer.")?;
        arms.reverse();
        Ok(Cell::wake(inner, nuclei, arms))
    }
    /// All living cells of the layer that is awake.
    pub fn living(&self) -> Big { self.cells.iter().map(|g| (&g.hi - &g.lo + 1) * &g.count).sum() }
    fn wake(arms: Big, nuclei: Big, outer: Vec<Big>) -> Self {
        Cell { arms, cells: vec![Group { hi: nuclei.clone(), lo: nuclei, count: big(1) }], freed: big(0), outer }
    }
    /// What a layer turns into when it may have run out of cells.
    fn settle(mut self) -> Option<Self> {
        if !self.cells.is_empty() { return Some(self); }
        if self.outer.is_empty() { return None; }
        let arms = self.outer.remove(0);
        Some(Cell::wake(arms, self.freed, self.outer))
    }
    fn emptied(&self, freed: Big) -> Option<Self> { Cell { arms: self.arms.clone(), cells: vec![], freed, outer: self.outer.clone() }.settle() }
    /// None if too big to write.
    fn layer(&self) -> Option<Layer> {
        let (b, mut hits, mut freed) = (&self.arms, big(0), self.freed.clone());
        for Group { hi, lo, count } in &self.cells {
            if *b == big(1) {
                if hi != lo { return None; }
                hits += count * (hi + 1);
                freed += count;
                continue;
            }
            if hi * b.bits() > big(MAX_BITS as i64) { return None; }
            let sum = (b.pow(small(hi) as u32 + 1) - b.pow(small(lo) as u32)) / (b - 1); // b^lo + ... + b^hi
            freed += count * &sum;
            hits += count * (b * sum - (hi - lo + 1)) / (b - 1);
        }
        Some(Layer { hits, freed })
    }
}
impl Rule for Cell {
    /// The order never changes the total number of hits.
    fn targets(&self) -> Option<Vec<(Big, Big)>> { Some(self.cells.iter().map(|g| (g.hi.clone(), g.lo.clone())).collect()) }
    /// target is the nuclei of the cell to hit. By default, the one with fewest.
    fn hit(&self, _: &Big, target: Option<&Big>) -> Result<(Option<Self>, Change)> {
        let k = target.or(self.cells.last().map(|g| &g.lo)).ok_or("There is no cell left.")?;
        if !self.cells.iter().any(|g| *k <= g.hi && *k >= g.lo) { return Err(format!("There is no cell with {k} nuclei.")); }
        let mut s = self.clone();
        s.cells = change(s.cells, k, &big(-1));
        if *k > big(0) {
            s.cells = change(s.cells, &(k - 1), &s.arms);
            return Ok((Some(s), Change::Split { nuclei: k.clone(), into: self.arms.clone() }));
        }
        s.freed += 1;
        let last = s.cells.is_empty();
        let next = s.settle();
        let woke = next.as_ref().filter(|_| last).map(|n| (n.arms.clone(), n.cells[0].hi.clone()));
        Ok((next, Change::Pop { woke }))
    }
    fn life(&self, _: &Big) -> Option<Big> {
        let (mut hits, mut s) = (big(0), Some(self.clone()));
        while let Some(now) = s {
            let r = now.layer()?;
            hits += r.hits;
            s = now.emptied(r.freed);
        }
        Some(hits)
    }
    fn bounds(&self, _: &Big) -> Option<Size> {
        let (mut sum, mut s) = (Size::Exact(big(0)), Some(self.clone()));
        // Hits to clear one cell with e nuclei and b arms, for b > 1: b^e * b/(b-1), less a bit under one
        let clear = |b: &Big, e: &Size| plus_int(&pow_size(b, e, b, &(b - 1)), -1);
        while let Some(now) = s {
            let freed = if let Some(r) = now.layer() {
                sum = plus_size(&sum, &r.hits.into());
                Size::Exact(r.freed)
            } else {
                let g = &now.cells[0];
                if now.cells.len() > 1 || g.hi != g.lo || g.count != big(1) || now.freed != big(0) { return None; } // only a layer nobody has hit yet
                let e = Size::Exact(g.hi.clone());
                sum = plus_size(&sum, &clear(&now.arms, &e));
                pow_size(&now.arms, &e, &big(1), &big(1))
            };
            match freed {
                Size::Exact(freed) => s = now.emptied(freed),
                mut freed => {      // the layers further out, whose nuclei can only be bounded
                    for b in &now.outer {
                        if *b == big(1) {
                            sum = plus_size(&sum, &plus_int(&freed, 1));
                            freed = Size::Exact(big(1));
                        } else {
                            sum = plus_size(&sum, &clear(b, &freed));
                            freed = pow_size(b, &freed, &big(1), &big(1));
                        }
                    }
                    return Some(sum);
                }
            }
        }
        Some(sum)
    }
    /// The same as `hits` hits that always aim at the cell with fewest nuclei.
    fn skip(&self, _: &Big, hits: &Big) -> (Option<Self>, Big) {
        let (mut left, mut state) = (hits.clone(), Some(self.clone()));
        while left > big(0) && let Some(mut s) = state.take() {
            if let Some(r) = s.layer() && r.hits <= left {
                left -= r.hits;
                state = s.emptied(r.freed);
                continue;
            }
            let b = s.arms.clone();
            while left > big(0) {
                let (k, n) = s.cells.last().map(|g| (g.lo.clone(), g.count.clone())).expect("a layer that outlasts the hits has cells");
                let reach = big(left.bits() as i64);            // one cell above this many nuclei outlasts what is left
                if b == big(1) {
                    let k = k - &left;
                    s.cells = vec![Group { hi: k.clone(), lo: k, count: big(1) }];
                    left = big(0);
                    break;
                }
                if k <= reach {
                    let e = small(&k) as u32;
                    let one = total(&b, e);
                    if one <= left {
                        let whole = (&left / &one).min(n);
                        s.cells = change(s.cells, &k, &-&whole);
                        left -= &whole * one;
                        s.freed += whole * b.pow(e);
                        continue;
                    }
                }
                // Split the newest cell again and again
                let down = if k > &reach + 1 { &k - reach } else { big(1) }.min(left.clone());
                s.cells = change(s.cells, &k, &big(-1));
                if down > big(1) {
                    s.cells.push(Group { hi: &k - 1, lo: &k - &down + 1, count: &b - 1 });
                    s.cells = change(s.cells, &(&k - &down), &b);
                } else {
                    s.cells = change(s.cells, &(k - 1), &b);
                }
                left -= down;
            }
            state = Some(s);
        }
        (state, hits - left)
    }
}
