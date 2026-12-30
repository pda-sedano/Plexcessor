//! Stage 2, Knuth's dragon. Always slashed at the leftmost segment. The dragon keeps a count n, which starts at 1 unless set.
//!   k spikes (k >= 1):       becomes n segments with k-1 spikes, and n goes back to 1
//!   no spikes (multiply):    becomes 3n addition segments, and n goes back to 0
//!   addition segment:        drops off, and n goes up by 1
//! So a multiply segment turns n into 3n, and m segments with k spikes turn 1 into 3 (k+1 up-arrows) m.
//! One segment with k spikes turns a starting n of 3 into 3 (k up-arrows) 3.
use super::{Change, Rule};
use crate::big::{Bound, MAX_BITS, Range, Size, big, dragon_size, plus_size, small, times_size};
use crate::{Big, Result};

/// Marks addition segments, in place of a number of spikes.
pub const ADD: i64 = -1;
const MOST_SPIKES: i64 = 100;

#[derive(Clone, Debug, PartialEq)]
pub struct Dragon {
    pub n: Big,
    /// (spikes, how many) from the left.
    pub segs: Vec<(i64, Big)>,
}

fn put(segs: &mut Vec<(i64, Big)>, k: i64, count: Big) {
    if count == big(0) { return; }
    match segs.first_mut() { Some((j, m)) if *j == k => *m += count, _ => segs.insert(0, (k, count)) }
}
fn cut(segs: &mut Vec<(i64, Big)>, count: &Big) { if segs[0].1 > *count { segs[0].1 -= count; } else { segs.remove(0); } }

/// Slash m segments with k spikes and everything they turn into: (hits, new n), or None once it takes more than 2^max hits.
fn clear(k: i64, m: &Big, n: &Big, max: u64) -> Option<(Big, Big)> {
    if k == ADD { return Some((m.clone(), n + m)); }
    if k == 0 {
        if *m > Big::from(max) { return None; }
        let p = big(3).pow(small(m) as u32);
        let hits: Big = m + n * 3 * (&p - 1) / 2;
        return (hits.bits() <= max).then(|| (hits, n * p));
    }
    let (mut hits, mut n, mut m) = (big(0), n.clone(), m.clone());
    while m > big(0) {
        let r = clear(k - 1, &n, &big(1), max)?;
        hits += r.0 + 1;
        n = r.1;
        if hits.bits() > max { return None; }
        m -= 1;
    }
    Some((hits, n))
}

impl Dragon {
    /// Spikes of each segment, left to right, and the starting count.
    pub fn new(spikes: &[i64], n: Big) -> Result<Self> {
        if spikes.is_empty() || spikes.iter().any(|k| !(0..=MOST_SPIKES).contains(k)) {
            return Err(format!("A dragon needs at least one segment, each with 0 to {MOST_SPIKES} spikes."));
        }
        if n < big(1) { return Err("A dragon's n must start at 1 or more.".into()); }
        let mut segs = vec![];
        for &k in spikes.iter().rev() { put(&mut segs, k, big(1)); }
        Ok(Dragon { n, segs })
    }
    fn slash(&mut self) -> Change {
        let k = self.segs[0].0;
        cut(&mut self.segs, &big(1));
        if k == ADD {
            self.n += 1;
            Change::Add { n: self.n.clone() }
        } else if k == 0 {
            let into: Big = &self.n * 3;
            put(&mut self.segs, ADD, into.clone());
            self.n = big(0);
            Change::Multiply { into }
        } else {
            let into = std::mem::replace(&mut self.n, big(1));
            put(&mut self.segs, k - 1, into.clone());
            Change::Spikes { spikes: k, into }
        }
    }
    fn alive(self) -> Option<Self> { (!self.segs.is_empty()).then_some(self) }
}
impl Rule for Dragon {
    fn hit(&self, _: &Big, _: Option<&Big>) -> Result<(Option<Self>, Change)> {
        let mut s = self.clone();
        let change = s.slash();
        Ok((s.alive(), change))
    }
    fn life(&self, _: &Big) -> Option<Big> {
        let (mut hits, mut n) = (big(0), self.n.clone());
        for (k, m) in &self.segs {
            let r = clear(*k, m, &n, MAX_BITS)?;
            hits += r.0;
            n = r.1;
        }
        Some(hits)
    }
    // (final n) <= hits on spiked and multiply segments <= 1.5 * c_k * (final n), with c_0 = 4/3 and c_k = 1/3 + 1.5*c_(k-1)
    fn bounds(&self, round: &Big) -> Option<Size> {
        if let Some(exact) = self.life(round) { return Some(exact.into()); }
        let (mut n, mut extra, mut segs) = (self.n.clone(), big(0), &self.segs[..]);
        if segs[0].0 == ADD {
            extra = segs[0].1.clone();
            n += &extra;
            segs = &segs[1..];
        }
        let (mut size, mut top, mut bottom) = (Size::Exact(n), big(4), big(3));
        for (k, m) in segs {
            let exact = if let Size::Exact(n) = &size { clear(*k, m, n, MAX_BITS) } else { None };
            size = exact.map_or_else(|| dragon_size(*k, m, &size), |r| r.1.into());
        }
        for _ in 0..segs.iter().map(|s| s.0).max().unwrap_or(0) {
            top = &bottom * 2 + top * 9;
            bottom *= 6;
        }
        let hi: Bound = times_size(&size, &(top * 3), &(bottom * 2)).hi;
        if let Size::Between(r) = &size && r.sharp && extra == big(0) { return Some(Size::Between(Box::new(Range { lo: r.lo.clone(), hi, sharp: true }))); }
        let lo = times_size(&size, &big(1), &big(1)).lo;
        Some(plus_size(&Size::Between(Box::new(Range { lo, hi, sharp: false })), &extra.into()))
    }
    fn skip(&self, _: &Big, hits: &Big) -> (Option<Self>, Big) {
        let (mut left, mut s) = (hits.clone(), self.clone());
        while left > big(0) && let Some((k, m)) = s.segs.first().cloned() {
            let max = left.bits();
            if let Some((used, n)) = clear(k, &m, &s.n, max) && used <= left {
                left -= used;
                s.n = n;
                s.segs.remove(0);
            } else if k == ADD {
                cut(&mut s.segs, &left);
                s.n += &left;
                left = big(0);
            } else if let Some((used, n)) = clear(k, &big(1), &s.n, max) && used <= left {
                left -= used;
                s.n = n;
                cut(&mut s.segs, &big(1));
            } else {
                left -= 1;
                s.slash();
            }
        }
        (s.alive(), hits - left)
    }
}
