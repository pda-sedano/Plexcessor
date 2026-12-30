//! The player's tree between fights: damage that carries over, trophies grafted on, and the pot that limits its size.
use crate::big::{at_most, big};
use crate::fight::{Body, Fight, Side};
use crate::rules::{State, Tree, tree::trim};
use crate::trophies::{compare, sum, trophy_for};
use crate::{Big, Result};

#[derive(Clone, Debug, PartialEq)]
pub struct Run {
    /// The whole tree with every graft.
    pub healthy: Tree,
    /// What is left of it, or None once it has died.
    pub now: Option<Tree>,
    /// The healthy tree must stay below this ordinal.
    pub pot: Vec<Big>,
}

/// What a graft did.
#[derive(Clone, Debug, PartialEq)]
pub struct Graft {
    /// What went on.
    pub added: Vec<Big>,
    /// The pot shrank the trophy.
    pub cut: bool,
    /// Rounds restart at 1 each fight, so in rare cases a damaged tree plus a graft would outlast the healthy tree plus the
    /// same graft. Damage must never pay, so then (or if it can't be ruled out) the graft simply heals the tree.
    pub healed: bool,
}

/// The part of a trophy that fits. A piece that would reach the pot's limit is cut down one power at a time until it fits.
pub fn fit(c: &[Big], trophy: &[Big], pot: &[Big]) -> Vec<Big> {
    let (mut out, mut carry) = (vec![big(0); trophy.len()], big(0));
    for k in (0..trophy.len()).rev() {
        let want = &trophy[k] + carry;
        let (mut lo, mut hi) = (big(0), want.clone());       // the most w^k pieces that fit, by bisection
        while lo < hi {
            let mid: Big = (&lo + &hi + 1) / 2;
            out[k].clone_from(&mid);
            if compare(&sum(c, &out), pot).is_lt() { lo = mid; } else { hi = mid - 1; }
        }
        carry = want - &lo;
        out[k] = lo;
    }
    trim(out)
}

/// Add pieces to a damaged tree. They count as untouched unless they are smaller than the biggest cracked piece, because the
/// cracked part must stay at the small end.
fn attach(Tree { c, whole }: &Tree, piece: &[Big]) -> Tree {
    let none = big(0);
    let lead = (0..c.len()).rev().find(|&i| c[i] > *whole.get(i).unwrap_or(&none)).unwrap_or(0);
    let untouched: Vec<Big> = piece.iter().enumerate().map(|(i, x)| if i > 0 && i >= lead { x.clone() } else { big(0) }).collect();
    Tree { c: sum(c, piece), whole: trim(sum(whole, &untouched)) }
}

impl Run {
    pub fn new(c: Vec<Big>, pot: Vec<Big>) -> Result<Self> {
        let healthy = Tree::new(c)?;
        Run { now: Some(healthy.clone()), healthy, pot: vec![] }.repot(pot)
    }
    pub fn regrow(&mut self) { self.now = Some(self.healthy.clone()); }
    pub fn repot(self, pot: Vec<Big>) -> Result<Self> {
        if compare(&self.healthy.c, &pot).is_ge() { return Err("That tree is too big for the pot.".into()); }
        Ok(Run { pot, ..self })
    }
    pub fn graft(&mut self, trophy: &[Big]) -> Result<Graft> {
        let added = fit(&self.healthy.c, trophy, &self.pot);
        self.healthy = Tree::new(sum(&self.healthy.c, &added))?;
        let now = attach(self.now.as_ref().ok_or("A dead tree can't be grafted onto.")?, &added);
        let (one, same) = (big(1), compare(&now.c, &self.healthy.c).is_eq());
        let healed = !same && at_most(&now.lasts(&one), &self.healthy.lasts(&one)) != Some(true);
        self.now = Some(if same || healed { self.healthy.clone() } else { now });
        Ok(Graft { cut: compare(&added, trophy).is_lt(), added, healed })
    }
    /// Bring a finished fight home. The player must have fought with `now`. Returns the trophy and its graft after a win.
    pub fn finish(&mut self, fight: &Fight) -> Result<Option<(Vec<Big>, Graft)>> {
        match (fight.winner.ok_or("The fight is not over.")?, &fight.sides.player.body) {
            (Side::Player, Body::Alive(State::Tree(left))) => self.now = Some(left.clone()),
            (Side::Player, _) => return Err("The player's fighter is not a tree.".into()),
            (Side::Monster, _) => { self.now = None; return Ok(None); }
        }
        let Some(trophy) = trophy_for(&fight.start.monster) else { return Ok(None) };
        let graft = self.graft(&trophy)?;
        Ok(Some((trophy, graft)))
    }
}
