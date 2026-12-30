//! The three ways to run a fight. A session holds the current fight, decides when the next strike happens, and returns what
//! happened. It has no clock: whoever owns the screen calls tick(ms). To let an animation finish, don't tick.
use crate::fight::{Fight, Hit, Limits, Resolved, Side};
use crate::{Big, Result};

/// Auto-resolve is not a mode you stay in: it is resolve(), allowed any time.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode { Manual, Auto }

#[derive(Clone, Debug, PartialEq)]
pub enum Event { Hit(Hit), Resolved(Resolved), Over { winner: Side } }

pub struct Session {
    pub fight: Fight,
    mode: Mode,
    turns_per_second: f64,
    /// How long the monster waits before it answers in manual mode, in milliseconds.
    pub reply_delay: f64,
    /// After this many turns in one tick it falls behind the clock. It never skips a turn.
    pub max_per_tick: usize,
    pub limits: Limits,
    wait: f64,
}

impl Session {
    /// The fight may be new, or one that was saved half way.
    pub fn new(fight: Fight) -> Self { Session { fight, mode: Mode::Manual, turns_per_second: 4., reply_delay: 500., max_per_tick: 5000, limits: Limits::default(), wait: 0. } }
    pub fn mode(&self) -> Mode { self.mode }
    pub fn set_mode(&mut self, mode: Mode) { (self.mode, self.wait) = (mode, 0.); }
    pub fn set_speed(&mut self, turns_per_second: f64) -> Result<()> {
        if !(turns_per_second > 0. && turns_per_second.is_finite()) { return Err("Speed must be above 0.".into()); }
        self.turns_per_second = turns_per_second;
        Ok(())
    }
    pub fn can_strike(&self) -> bool { self.mode == Mode::Manual && self.fight.winner.is_none() && self.fight.turn == Side::Player }

    fn play(&mut self, target: Option<&Big>, out: &mut Vec<Event>) -> Result<()> {
        out.push(Event::Hit(self.fight.strike(target)?));
        out.extend(self.fight.winner.map(|winner| Event::Over { winner }));
        Ok(())
    }
    /// The player's click. Does nothing unless it is manual mode and the player's turn.
    pub fn strike(&mut self, target: Option<&Big>) -> Result<Vec<Event>> {
        let mut out = vec![];
        if self.can_strike() {
            self.play(target, &mut out)?;
            self.wait = 0.;
        }
        Ok(out)
    }
    /// Time passes: the monster answers in manual mode, both sides fight in auto-turn.
    pub fn tick(&mut self, ms: f64) -> Result<Vec<Event>> {
        let mut out = vec![];
        if self.fight.winner.is_some() || self.can_strike() { return Ok(out); }
        self.wait += ms;
        if self.mode == Mode::Manual {
            if self.wait >= self.reply_delay {
                self.wait = 0.;
                self.play(None, &mut out)?;
            }
            return Ok(out);
        }
        let (gap, mut turns) = (1000. / self.turns_per_second, 0);
        while self.wait >= gap && self.fight.winner.is_none() {
            if turns == self.max_per_tick { self.wait = 0.; break; }
            self.wait -= gap;
            turns += 1;
            self.play(None, &mut out)?;
        }
        Ok(out)
    }
    /// Auto-resolve. Returns nothing and changes nothing if the fight is over or the result can't be proven.
    pub fn resolve(&mut self) -> Result<Vec<Event>> {
        if self.fight.winner.is_some() { return Ok(vec![]); }
        Ok(self.fight.resolve(&self.limits)?.map_or(vec![], |r| { let winner = r.winner; vec![Event::Resolved(r), Event::Over { winner }] }))
    }
}
