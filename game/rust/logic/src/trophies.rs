//! What a beaten monster is worth. A trophy is a reward the game chooses, not the monster's true ordinal: every monster so
//! far is finite. Change `reward` to change the rewards.
//!
//! Tree pieces are written as coefficients, smallest power first: [2, 0, 1] is w^2 + 2.
use crate::big::{at_most, big};
use crate::rules::{Rule, State, Tree, dragon::ADD};
use crate::Big;
use std::cmp::Ordering;

pub const MATCH_PIECES: i64 = 3;

struct Reward {
    /// The full trophy, from the monster as it was at the start of the fight.
    piece: Vec<Big>,
    /// Stops cheap monsters from paying out big trophies. The monster's match is the first w^k*j that beats it, with k as
    /// small as possible and j at most MATCH_PIECES. With reach 0 a trophy is never bigger than the match, with reach r
    /// never bigger than w^(k+r). None means no limit.
    reach: Option<usize>,
}
fn reward(monster: &State) -> Option<Reward> {
    Some(match monster {
        // n heads give n plain knots
        State::Stack(s) => Reward { piece: vec![s.n.clone()], reach: None },
        // n layers of paramecium give w^2*n
        State::Cell(s) => Reward { piece: at(2, big(s.outer.len() as i64 + 1)), reach: Some(0) },
        // each segment with k spikes gives w^(k+1), so a multiplication segment (no spikes) gives w
        State::Dragon(s) => Reward { piece: s.segs.iter().filter(|g| g.0 != ADD).fold(vec![], |c, (k, m)| sum(&c, &at(*k as usize + 1, m.clone()))), reach: Some(1) },
        State::Tree(_) => return None,
    })
}

/// w^k*n
pub fn at(k: usize, n: Big) -> Vec<Big> { let mut c = vec![big(0); k]; c.push(n); c }
/// Adds piece by piece.
pub fn sum(a: &[Big], b: &[Big]) -> Vec<Big> {
    let (mut long, short) = if a.len() < b.len() { (b.to_vec(), a) } else { (a.to_vec(), b) };
    for (x, y) in long.iter_mut().zip(short) { *x += y; }
    long
}
/// Which ordinal is bigger.
pub fn compare(a: &[Big], b: &[Big]) -> Ordering {
    let none = big(0);
    (0..a.len().max(b.len())).rev().map(|i| a.get(i).unwrap_or(&none).cmp(b.get(i).unwrap_or(&none))).find(|o| o.is_ne()).unwrap_or(Ordering::Equal)
}
/// The match described above, as (power, pieces), or None if nothing up to w^40 provably wins.
pub fn matching(monster: &State) -> Option<(usize, i64)> {
    let round = big(1);
    let life = monster.bounds(&round)?;
    (0..=40).flat_map(|k| (1..=MATCH_PIECES).map(move |j| (k, j)))
        .find(|&(k, j)| at_most(&life, &Tree { c: at(k, big(j)), whole: vec![] }.lasts(&round)) == Some(true))
}
/// The trophy for beating this monster (as it was at the start), or None if it has none.
pub fn trophy_for(monster: &State) -> Option<Vec<Big>> {
    let Reward { piece, reach } = reward(monster)?;
    if let Some(reach) = reach && let Some((power, pieces)) = matching(monster) {
        let most = if reach > 0 { at(power + reach, big(1)) } else { at(power, big(pieces)) };
        if compare(&piece, &most).is_gt() { return Some(most); }
    }
    Some(piece)
}
