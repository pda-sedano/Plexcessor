//! Certified sizes for numbers far too big to write down. Used only to prove which side lasts longer.
//!
//! A `Size` is exact when it can be, otherwise proven bounds with lo <= the true value <= hi. A bound is either a real below
//! 10^200, held as a whole number with F bits after the point, or `Up(k, y)`, meaning D_k(y), where
//!   D_1(y) = 3^y;  D_k(y) = 3^y for 0 <= y <= 1 and D_(k-1)(D_k(y-1)) above.  For whole y this is 3 (k up-arrows) y.
//! Every rounded step is pushed outwards by one part in 10^130, far more than its rounding error (about 1 part in 10^185).
//! A port of fight-engine/engine/big.js, and compared with it bit for bit in the tests.
use crate::Big;
use Bound::{Real, Up};
use Size::{Between, Exact};
use std::sync::LazyLock;

const F: u64 = 640;
/// Whole numbers up to this many bits are kept exactly.
pub const MAX_BITS: u64 = 100_000;

#[derive(Clone, Debug, PartialEq)]
pub enum Bound { Real(Big), Up(i64, Box<Bound>) }

#[derive(Clone, Debug, PartialEq)]
pub struct Range {
    pub lo: Bound,
    pub hi: Bound,
    /// lo is an exact up-arrow expression, so it needs no safety margin.
    pub sharp: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Size { Exact(Big), Between(Box<Range>) }

impl Size {
    pub fn exact(self) -> Option<Big> { if let Exact(n) = self { Some(n) } else { None } }
}
impl From<Big> for Size { fn from(n: Big) -> Self { Exact(n) } }

/// Which way to round.
#[derive(Clone, Copy, PartialEq)]
enum To { Down, Up }

struct Known { one: Big, ln2: Big, ln3: Big, lim: Big, log_lim: Big, log2: Big, half: Big, tiny: Big, nine: Big, e190: Big, e200: Big }
static K: LazyLock<Known> = LazyLock::new(|| {
    let one = Big::from(1) << F;
    let (mut t, zz, mut ln2) = (&one / 3, &one / 9, big(0));
    let mut i = 1;
    while t != big(0) {
        ln2 += &t / i;
        t = mul(&t, &zz);
        i += 2;
    }
    ln2 *= 2;
    let ln3 = ln_with(&(&one * 3), &one, &ln2);
    let log = |x: &Big| (ln_with(x, &one, &ln2) << F) / &ln3;
    let e200 = big(10).pow(200);
    let lim = &e200 << F;
    Known {
        log_lim: log(&lim), log2: log(&(&one * 2)), half: &one / 2, tiny: big(10).pow(130), nine: &one * 9, e190: big(10).pow(190),
        lim, e200, ln2, ln3, one,
    }
});

pub fn big(n: i64) -> Big { Big::from(n) }
fn fixed(a: &Big, b: &Big) -> Big { (a << F) / b }
fn mul(a: &Big, b: &Big) -> Big { (a * b) >> F }
/// An ordinary integer, for numbers already known to be small.
pub fn small(n: &Big) -> u64 { u64::try_from(n).expect("a number known to be small") }

// x > 0
fn ln_with(x: &Big, one: &Big, ln2: &Big) -> Big {
    let s = x.bits() as i64 - 1 - F as i64;
    let m = if s >= 0 { x >> s } else { x << -s }; // in [1, 2)
    let z = ((&m - one) << F) / (&m + one);
    let zz = mul(&z, &z);
    let (mut t, mut sum, mut i) = (z, big(0), 1);
    while t != big(0) {
        sum += &t / i;
        t = mul(&t, &zz);
        i += 2;
    }
    sum * 2 + ln2 * s
}
fn log3(x: &Big) -> Big { (ln_with(x, &K.one, &K.ln2) << F) / &K.ln3 }
fn pow3(y: &Big) -> Big {
    let n = y >> F;
    let r: Big = mul(&(y - (&n << F)), &K.ln3) >> 8;
    let (mut t, mut sum, mut i) = (K.one.clone(), big(0), 1);
    while t != big(0) {
        sum += &t;
        t = mul(&t, &r) / i;
        i += 1;
    }
    for _ in 0..8 { sum = mul(&sum, &sum); }
    if n >= big(0) { sum * big(3).pow(small(&n) as u32) } else if n < big(-1000) { big(0) } else { sum / big(3).pow(small(&-n) as u32) }
}

fn up(k: i64, y: Bound) -> Bound {
    let Real(y) = y else { return Up(k, Box::new(y)) };
    if k == 1 { return if y < K.log_lim { Real(pow3(&y)) } else { Up(1, Box::new(Real(y))) }; }
    if y <= K.one { return Real(pow3(&y)); }
    if y <= K.nine { up(k - 1, up(k, Real(y - &K.one))) } else { Up(k, Box::new(Real(y))) }
}
fn real(x: Big) -> Bound { if x < K.lim { Real(x) } else { Up(1, Box::new(Real(log3(&x)))) } }
fn nudge(x: &Bound, to: To) -> Bound {
    match x {
        Real(x) => {
            let by = Big::from(x.magnitude().clone()) / &K.tiny + 4;
            Real(if to == To::Up { x + by } else { x - by })
        }
        Up(k, y) => up(*k, nudge(y, to)),
    }
}
fn plus(x: &Bound, c: &Big, to: To) -> Bound { // c small
    if let Real(x) = x { real(x + c) } else { nudge(x, to) }
}
fn times(x: &Bound, c: &Big, to: To) -> Bound { // c small
    match x {
        Real(x) => real(mul(x, c)),
        Up(1, y) if let Real(y) = &**y => up(1, nudge(&Real(y + log3(c)), to)),
        _ => nudge(x, to),
    }
}
fn add(a: &Bound, b: &Bound, to: To) -> Bound {
    if let (Real(a), Real(b)) = (a, b) { return real(a + b); }
    // The low side is just the larger one: any of the two is a valid lower bound. The high side is twice the larger one,
    // nudged further when it isn't certain which is larger, since then they agree to within a few roundings.
    let a_real = matches!(a, Real(_));
    let sure = matches!(b, Real(_)) || (!a_real && more(a, b));
    let most = if sure { a } else { b };
    if to == To::Down { return most.clone(); }
    let mut high = most.clone();
    if !sure && !a_real && !more(b, a) { for _ in 0..10 { high = nudge(&high, To::Up); } }
    times(&high, &(&K.one * 2), To::Up)
}
/// The inverse of D_k.
fn down(k: i64, x: &Bound, to: To) -> Bound {
    match x {
        Real(r) if k == 1 || *r < &K.one * 3 => Real(log3(r)),
        Real(_) => match down(k, &down(k - 1, x, to), to) {
            Real(r) => Real(r + &K.one),
            other => other, // can't happen: the inverse of a real is a real
        },
        Up(j, y) if *j == k => (**y).clone(),
        Up(j, _) if *j < k => plus(&down(k, &down(k - 1, x, to), to), &K.one, to),
        _ => up(k + 1, plus(&down(k + 1, x, to), &-&K.one, to)),
    }
}
/// True only when a > b is certain.
fn more(a: &Bound, b: &Bound) -> bool {
    let (mut a, mut b) = (a.clone(), b.clone());
    loop {
        match (&a, &b) {
            (Real(x), Real(y)) => return x > y,
            (Real(_), _) => return false,
            (_, Real(_)) => return true,
            (Up(j, _), Up(k, _)) => {
                let k = *j.min(k);
                (a, b) = (down(k, &a, To::Down), down(k, &b, To::Up));
            }
        }
    }
}
fn f2(x: &Bound, to: To) -> Bound {
    match x {
        Real(x) => nudge(&up(1, Real(log3(x) + mul(x, &K.log2))), to),
        Up(1, y) if let Real(y) = &**y => {
            let extra = if *y < big(2000) << F { mul(y, &pow3(&-y)) } else { big(0) };
            Up(1, Box::new(up(1, nudge(&Real(y + log3(&(&K.log2 + extra))), to))))
        }
        _ => Up(1, Box::new(nudge(x, to))),
    }
}
// f_k applied m times to x >= 2, from 2*D_(k-1)^m(x/2) <= f_k^m(x) <= D_(k-1)^m(3x)/3
fn iterate(k: i64, m: &Bound, x: &Bound, to: To) -> Bound {
    if k == 0 { return add(x, m, to); }
    if k == 1 {
        return match m {
            Real(m) if *m < big(600) << F => nudge(&times(x, &pow3(&mul(m, &K.log2)), to), to),
            _ => up(1, nudge(&add(&times(m, &K.log2, to), &down(1, x, to), to), to)),
        };
    }
    let (mut m, mut x) = (m.clone(), x.clone());
    if let Real(m) = &mut m {
        for _ in 0..if k == 2 { 40 } else { 3 } {
            if *m <= big(0) || matches!(&x, Up(j, _) if *j != 1) { break; }
            x = if k == 2 { f2(&x, to) } else { iterate(k - 1, &x, &x, to) };
            *m -= &K.one;
        }
        if *m <= big(0) { return x; }
    }
    let y = times(&x, &if to == To::Up { &K.one * 3 } else { K.half.clone() }, to);
    up(k, nudge(&add(&m, &down(k, &y, to), to), to))
}
fn repeat(k: i64, m: &Bound, x: &Bound, to: To) -> Bound { // the same for any x >= 1
    if matches!(m, Real(m) if *m <= big(0)) { return x.clone(); }
    if matches!(x, Real(x) if *x < &K.one * 2) {
        if k == 0 { return add(x, m, to); }
        let m = match m { Real(m) => Real(m - &K.one), _ if to == To::Up => m.clone(), _ => nudge(m, To::Down) };
        return repeat(k, &m, &Real(&K.one * 2), to);
    }
    iterate(k, m, x, to)
}

// ---- sizes

fn number(n: &Big) -> Bound {
    if *n < K.e200 { return Real(n << F); }
    let s = n.bits().saturating_sub(700);
    Up(1, Box::new(Real(log3(&((n >> s) << F)) + ((big(s as i64) << F) * &K.ln2) / &K.ln3)))
}
fn range(x: &Size) -> Range {
    match x {
        Exact(n) if *n < K.e190 => Range { lo: number(n), hi: number(n), sharp: false },
        Exact(n) => Range { lo: nudge(&number(n), To::Down), hi: nudge(&number(n), To::Up), sharp: false },
        Between(r) => (**r).clone(),
    }
}
fn both(lo: Bound, hi: Bound) -> Size { Between(Box::new(Range { lo, hi, sharp: false })) }

/// a <= b: true or false when proven, None when the bounds overlap.
pub fn at_most(a: &Size, b: &Size) -> Option<bool> {
    if let (Exact(a), Exact(b)) = (a, b) { return Some(a <= b); }
    let (a, b) = (range(a), range(b));
    if more(&b.lo, &a.hi) { Some(true) } else if more(&a.lo, &b.hi) { Some(false) } else { None }
}
pub fn plus_size(a: &Size, b: &Size) -> Size {
    match (a, b) {
        (Exact(a), Exact(b)) => Exact(a + b),
        (Between(a), Exact(n)) if *n < big(0) => {
            let less = n << F;
            let part = |x: &Bound, to| match plus(x, &less, to) { Real(v) if v < big(0) => Real(big(0)), v => v };
            both(part(&a.lo, To::Down), part(&a.hi, To::Up))
        }
        _ => {
            let (a, b) = (range(a), range(b));
            both(add(&a.lo, &b.lo, To::Down), add(&a.hi, &b.hi, To::Up))
        }
    }
}
pub fn plus_int(a: &Size, n: i64) -> Size { plus_size(a, &Exact(big(n))) }
/// b^e, times top/bottom
pub fn pow_size(b: &Big, e: &Size, top: &Big, bottom: &Big) -> Size {
    if [b, top, bottom].iter().all(|x| **x == big(1)) { return Exact(big(1)); }
    if let Exact(e) = e && top == bottom && e * b.bits() < big(MAX_BITS as i64) { return Exact(b.pow(small(e) as u32)); }
    let (e, l, by) = (range(e), log3(&(b << F)), fixed(top, bottom));
    let part = |e: &Bound, to| times(&up(1, nudge(&times(e, &l, to), to)), &by, to);
    both(part(&e.lo, To::Down), part(&e.hi, To::Up))
}
/// f_k applied m times to p, exactly, or None once it is certain to pass 2^max. f_0(p) = p + 1, f_k(p) = f_(k-1) applied p times.
pub fn grow_exact(k: i64, m: &Big, p: &Big, max: u64) -> Option<Big> {
    let limit = Big::from(max);
    let mut p = p.clone();
    if k == 0 {
        p += m;
    } else if k == 1 {
        if *m > limit { return None; }
        p <<= small(m);
    } else {
        let mut m = m.clone();
        while m > big(0) {
            if p > limit { return None; }
            p = if k == 2 { &p << small(&p) } else { grow_exact(k - 1, &p, &p, max)? };
            m -= 1;
        }
    }
    (p.bits() <= max).then_some(p)
}
/// f_k applied m times to p
pub fn grow(k: i64, m: &Size, p: &Size) -> Size {
    if *m == Exact(big(0)) { return p.clone(); }
    if let (Exact(m), Exact(n)) = (m, p) {
        if let Some(x) = grow_exact(k, m, n, MAX_BITS) { return Exact(x); }
        if k > 2 && *n <= big(50) {
            let once = grow_exact(k, &big(1), n, MAX_BITS).map_or_else(|| grow(k - 1, p, p), Exact);
            return grow(k, &Exact(m - 1), &once);
        }
    }
    let times = match m { Exact(m) => Range { lo: number(m), hi: number(m), sharp: false }, Between(r) => (**r).clone() };
    let p = range(p);
    both(repeat(k, &times.lo, &p.lo, To::Down), repeat(k, &times.hi, &p.hi, To::Up))
}
/// m dragon segments with k spikes, slashed when the count is n: the new n
pub fn dragon_size(k: i64, m: &Big, n: &Size) -> Size {
    // From an exact count, spiked segments give an exact up-arrow expression, with nothing rounded: sharp marks that.
    let from = match n { Exact(n) if *n < K.e190 => Some(number(n)), Between(r) if r.sharp => Some(r.lo.clone()), _ => None };
    let few = (*m <= big(8)).then(|| small(m));
    if k > 0 && let (Some(count), Some(mut x)) = (few, from) {
        for _ in 0..count { x = up(k, x); }
        return Between(Box::new(Range { lo: x.clone(), hi: x, sharp: true }));
    }
    let (many, n) = (number(m), range(n));
    let part = |x: &Bound, to| {
        if k == 0 {
            return if *m < big(400) { nudge(&times(x, &(big(3).pow(small(m) as u32) << F), to), to) } else { up(1, nudge(&add(&many, &down(1, x, to), to), to)) };
        }
        let Some(count) = few else { return up(k + 1, nudge(&add(&many, &down(k + 1, x, to), to), to)) };
        let mut x = x.clone();
        for _ in 0..count { x = nudge(&up(k, x), to); }
        x
    };
    both(part(&n.lo, To::Down), part(&n.hi, To::Up))
}
pub fn times_size(x: &Size, top: &Big, bottom: &Big) -> Range {
    let (x, by) = (range(x), fixed(top, bottom));
    Range { lo: nudge(&times(&x.lo, &by, To::Down), To::Down), hi: nudge(&times(&x.hi, &by, To::Up), To::Up), sharp: false }
}

/// A proven lower bound that can be printed: a whole number, or base (arrows) times, where times is another such bound.
#[derive(Clone, Debug, PartialEq)]
pub enum Printable { Whole(Big), Tower { base: i64, arrows: i64, times: Box<Printable> } }
pub fn at_least(size: &Size) -> Printable {
    fn show(x: &Bound, sharp: bool) -> Printable {
        match x {
            Real(x) => Printable::Whole(x >> F),
            Up(1, y) if !sharp && let Real(y) = &**y => {
                let tens = (mul(y, &((&K.one << F) / log3(&(&K.one * 10)))) - 4) >> F;
                Printable::Tower { base: 10, arrows: 1, times: Box::new(Printable::Whole(tens)) }
            }
            Up(k, y) => Printable::Tower { base: 3, arrows: *k, times: Box::new(show(y, sharp)) },
        }
    }
    match size {
        Exact(n) => Printable::Whole(n.clone()),
        Between(r) if r.sharp => show(&r.lo, true),
        Between(r) => show(&nudge(&r.lo, To::Down), false),
    }
}
