//! The fight itself: whose turn it is, what a hit does, who has won. Plain data: nothing here knows about time, animation,
//! clicks or the page. Each kind of fighter has its own file in rules/.
use crate::big::{Size, at_most, big, plus_int};
use crate::rules::tree::Ended;
use crate::rules::{Change, Rule, State};
use crate::{Big, Result};
use std::ops::{Index, IndexMut};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Side { Player, Monster }
impl Side { pub fn other(self) -> Self { if self == Side::Player { Side::Monster } else { Side::Player } } }

/// Fights where the winner takes more than max_hits hits use capped damage. Both numbers can be tuned.
#[derive(Clone, Debug)]
pub struct Limits { pub max_hits: Big, pub late_round: Big }
impl Default for Limits { fn default() -> Self { Limits { max_hits: big(10).pow(150), late_round: big(500) } } }

#[derive(Clone, Debug, PartialEq)]
pub enum Body {
    Alive(State),
    Dead,
    /// A monster that won a fight too long to follow: alive, but nobody can say what it looks like.
    Unknown,
}
#[derive(Clone, Debug, PartialEq)]
pub struct Fighter {
    pub kind: &'static str,
    pub body: Body,
    /// Hits taken so far, or None if that can't be written down.
    pub hits: Option<Big>,
}
impl Fighter {
    fn new(state: State) -> Self { Fighter { kind: state.kind(), body: Body::Alive(state), hits: Some(big(0)) } }
    pub fn state(&self) -> Option<&State> { if let Body::Alive(s) = &self.body { Some(s) } else { None } }
    fn now(&self) -> Result<(&State, &Big)> { self.state().zip(self.hits.as_ref()).ok_or_else(|| "A fight that isn't over needs two living fighters.".into()) }
}

/// One of something for each side.
#[derive(Clone, Debug, PartialEq)]
pub struct Pair<T> { pub player: T, pub monster: T }
impl<T> Index<Side> for Pair<T> {
    type Output = T;
    fn index(&self, s: Side) -> &T { if s == Side::Player { &self.player } else { &self.monster } }
}
impl<T> IndexMut<Side> for Pair<T> { fn index_mut(&mut self, s: Side) -> &mut T { if s == Side::Player { &mut self.player } else { &mut self.monster } } }

#[derive(Clone, Debug, PartialEq)]
pub struct Fight {
    pub sides: Pair<Fighter>,
    pub first: Side,
    pub turn: Side,
    /// Starts at 1 and goes up once both sides have struck. None if it can't be written down.
    pub round: Option<Big>,
    pub winner: Option<Side>,
    /// Both opening states, so that a capped result never depends on when auto-resolve was pressed.
    pub start: Pair<State>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Hit { pub by: Side, pub on: Side, pub round: Big, pub kind: &'static str, pub change: Change }

/// How an auto-resolve ended.
#[derive(Clone, Debug, PartialEq)]
pub struct Resolved {
    pub winner: Side,
    /// The fight was too long to play out, so a winning player got capped damage.
    pub capped: bool,
    /// For a fight too long to play out: hits it took to kill the loser, exact or proven bounds.
    pub length: Option<Size>,
    pub ended: Option<Ended>,
}

const OVER: &str = "The fight is over.";

impl Fight {
    /// The states may be fresh or already damaged.
    pub fn new(player: State, monster: State, first: Side) -> Self {
        let start = Pair { player: player.clone(), monster: monster.clone() };
        Fight { sides: Pair { player: Fighter::new(player), monster: Fighter::new(monster) }, first, turn: first, round: Some(big(1)), winner: None, start }
    }

    /// What the side to move can aim at, or None if there is no choice.
    pub fn targets(&self) -> Option<Vec<(Big, Big)>> { if self.winner.is_some() { None } else { self.sides[self.turn.other()].state()?.targets() } }

    /// The side whose turn it is hits the other once. A wrong target changes nothing.
    pub fn strike(&mut self, target: Option<&Big>) -> Result<Hit> {
        let round = self.round.clone().filter(|_| self.winner.is_none()).ok_or(OVER)?;
        let (by, on) = (self.turn, self.turn.other());
        let was = &mut self.sides[on];
        let (state, hits) = was.now()?;
        let ((state, change), hits) = (state.hit(&round, target)?, hits + 1);
        was.hits = Some(hits);
        if let Some(state) = state {
            was.body = Body::Alive(state);
            self.turn = on;
            if by != self.first { self.round = Some(&round + 1); }
        } else {
            was.body = Body::Dead;
            self.winner = Some(by);
        }
        Ok(Hit { by, on, round, kind: self.sides[on].kind, change })
    }

    /// Jump to the end, from any point in a fight.
    /// If the winner takes at most limits.max_hits hits, the result is exactly what playing every turn (with default targets)
    /// gives. Otherwise the winner is still proven, and a winning player gets capped damage. Numbers of hits and rounds that
    /// can't be written down are then None.
    /// Ok(None), changing nothing, when the winner or the damage can't be proven. It never guesses.
    pub fn resolve(&mut self, limits: &Limits) -> Result<Option<Resolved>> {
        let round = self.round.clone().filter(|_| self.winner.is_none()).ok_or(OVER)?;
        let (a, b) = (self.turn, self.turn.other());
        let ((state_a, hits_a), (state_b, hits_b)) = (self.sides[a].now()?, self.sides[b].now()?);
        // Rounds in which each side takes its next hit.
        let round_a = if b == self.first { &round + 1 } else { round.clone() };
        let (life_a, life_b) = (state_a.life(&round_a), state_b.life(&round));
        // a moves next, so a wins if b dies on a's Lth strike while a survives the L-1 strikes in between.
        let (winner, used_a, used_b) = match (life_a, life_b) {
            (None, None) => return Ok(self.resolve_long(None, limits)),
            (Some(la), Some(lb)) if lb > la => (b, la.clone(), la),
            (Some(la), None) => (b, la.clone(), la),
            (_, Some(lb)) => (a, &lb - 1, lb),
        };
        let (total_a, total_b) = (hits_a + &used_a, hits_b + &used_b);
        if *(if winner == a { &total_a } else { &total_b }) > limits.max_hits { return Ok(self.resolve_long(Some(winner), limits)); }
        let left = if winner == a { state_a.skip(&round_a, &used_a) } else { state_b.skip(&round, &used_b) }.0.ok_or("Both sides died: a rule is wrong.")?;
        self.sides[a].hits = Some(total_a);
        self.sides[b].hits = Some(total_b);
        self.sides[winner].body = Body::Alive(left);
        self.sides[winner.other()].body = Body::Dead;
        self.round.clone_from(&self.sides[winner.other()].hits);     // the loser is hit once in every round, the last one included
        (self.turn, self.winner) = (winner, Some(winner));
        Ok(Some(Resolved { winner, capped: false, length: None, ended: None }))
    }

    fn resolve_long(&mut self, winner: Option<Side>, limits: &Limits) -> Option<Resolved> {
        let one = big(1);
        let (mine, its) = (self.start.player.bounds(&one)?, self.start.monster.bounds(&one)?);
        let winner = match winner {
            Some(w) => w,
            None if at_most(&if self.first == Side::Player { its.clone() } else { plus_int(&its, 1) }, &mine)? => Side::Player,
            None => Side::Monster,
        };
        let (length, body, ended) = if winner == Side::Player {
            let State::Tree(tree) = &self.start.player else { return None };       // only trees have a rule for capped damage
            let damage = tree.capped(&its, limits)?;
            (its, Body::Alive(State::Tree(damage.state)), Some(damage.ended))
        } else {
            (mine, Body::Unknown, None)
        };
        let exact = length.clone().exact();
        self.sides[winner].body = body;
        self.sides[winner].hits = exact.as_ref().map(|n| if winner == self.first { n - 1 } else { n.clone() });
        self.sides[winner.other()].body = Body::Dead;
        self.sides[winner.other()].hits.clone_from(&exact);
        self.round = exact;
        (self.turn, self.winner) = (winner, Some(winner));
        Some(Resolved { winner, capped: winner == Side::Player, length: Some(length), ended })
    }
}
