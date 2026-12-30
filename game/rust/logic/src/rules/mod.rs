//! One file per kind of fighter. To add a monster: write its file, then add it to `fighters!` below and to `data.rs`, and
//! give it a trophy in `trophies.rs`.
//!
//! Numbers are exact: every count is a `Big`.
pub mod cell;
pub mod dragon;
pub mod stack;
pub mod tree;

use crate::big::Size;
use crate::{Big, Result};
pub use {cell::Cell, dragon::Dragon, stack::Stack, tree::Tree};

/// What a hit did, for the screen to show.
#[derive(Clone, Debug, PartialEq)]
pub enum Change {
    /// A linear monster lost one piece.
    Drop { left: Big },
    /// A cell split into some cells with one nucleus less.
    Split { nuclei: Big, into: Big },
    /// An empty cell died. If it was the last one of its layer, the next layer woke up with (arms, nuclei).
    Pop { woke: Option<(Big, Big)> },
    /// Dragon: an addition segment dropped off, and the count is now n.
    Add { n: Big },
    /// Dragon: a multiplication segment became this many addition segments.
    Multiply { into: Big },
    /// Dragon: a segment became this many segments with one spike less.
    Spikes { spikes: i64, into: Big },
    /// The tree lost one plain knot.
    Knot,
    /// The tree lost a w^power piece and grew these smaller pieces.
    Sprout { power: usize, grew: Vec<Big> },
    /// The tree's last leaf.
    Last,
}

pub trait Rule: Sized {
    /// One literal hit. The state is None when it dies.
    fn hit(&self, round: &Big, target: Option<&Big>) -> Result<(Option<Self>, Change)>;
    /// Hits it can still take from this round on, or None if that can't be written down.
    fn life(&self, round: &Big) -> Option<Big>;
    /// The same, or proven bounds when it can't be written down. None if not even that is known.
    fn bounds(&self, round: &Big) -> Option<Size> { self.life(round).map(Size::Exact) }
    /// Exactly the same as that many hits, but instant. Also returns the hits used, which is less if it dies on the way.
    fn skip(&self, round: &Big, hits: &Big) -> (Option<Self>, Big);
    /// What the attacker may aim at, if there is a choice: ranges (most, fewest) of nuclei.
    fn targets(&self) -> Option<Vec<(Big, Big)>> { None }
}

macro_rules! fighters {
    ($($name:ident = $word:literal),*) => {
        #[derive(Clone, Debug, PartialEq)]
        pub enum State { $($name($name)),* }
        impl State {
            pub fn kind(&self) -> &'static str { match self { $(State::$name(_) => $word),* } }
        }
        impl Rule for State {
            fn hit(&self, round: &Big, target: Option<&Big>) -> Result<(Option<Self>, Change)> {
                Ok(match self { $(State::$name(s) => { let (s, c) = s.hit(round, target)?; (s.map(State::$name), c) }),* })
            }
            fn life(&self, round: &Big) -> Option<Big> { match self { $(State::$name(s) => s.life(round)),* } }
            fn bounds(&self, round: &Big) -> Option<Size> { match self { $(State::$name(s) => s.bounds(round)),* } }
            fn skip(&self, round: &Big, hits: &Big) -> (Option<Self>, Big) {
                match self { $(State::$name(s) => { let (s, used) = s.skip(round, hits); (s.map(State::$name), used) }),* }
            }
            fn targets(&self) -> Option<Vec<(Big, Big)>> { match self { $(State::$name(s) => s.targets()),* } }
        }
    };
}
fighters!(Stack = "stack", Cell = "cell", Dragon = "dragon", Tree = "tree");
