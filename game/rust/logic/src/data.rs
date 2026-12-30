//! Every state as plain data (JSON), for saving and for handing to the screen, and back again. Loading checks everything, so
//! a damaged save gives an error and never a crash.
//! Big counts are written as strings ending in n, such as "12n". Same layout as the JavaScript engine's saves.
use crate::big::{Bound, Printable, Size, at_least};
use crate::fight::{Body, Fight, Fighter, Hit, Pair, Resolved, Side};
use crate::rules::{Cell, Change, Dragon, Stack, State, Tree, cell::Group, dragon::ADD, tree::Ended};
use crate::run::{Graft, Run};
use crate::session::Event;
use crate::{Big, Result};
use serde_json::{Value, json};

const MOST_DIGITS: usize = 40_000;

pub trait Data { fn data(&self) -> Value; }
impl Data for Big { fn data(&self) -> Value { Value::String(format!("{self}n")) } }
impl Data for [Big] { fn data(&self) -> Value { self.iter().map(Data::data).collect() } }
impl Data for Vec<Big> { fn data(&self) -> Value { self[..].data() } }
impl<T: Data> Data for Option<T> { fn data(&self) -> Value { self.as_ref().map_or(Value::Null, Data::data) } }
impl Data for Side { fn data(&self) -> Value { json!(if *self == Side::Player { "player" } else { "monster" }) } }
impl Data for Tree { fn data(&self) -> Value { json!({ "c": self.c.data(), "whole": self.whole.data() }) } }
impl Data for State {
    fn data(&self) -> Value {
        match self {
            State::Stack(s) => json!({ "n": s.n.data() }),
            State::Cell(s) => json!({
                "arms": s.arms.data(), "freed": s.freed.data(), "outer": s.outer.data(),
                "cells": s.cells.iter().map(|g| json!([g.hi.data(), g.lo.data(), g.count.data()])).collect::<Vec<_>>(),
            }),
            State::Dragon(s) => json!({ "n": s.n.data(), "segs": s.segs.iter().map(|(k, m)| json!([k, m.data()])).collect::<Vec<_>>() }),
            State::Tree(s) => s.data(),
        }
    }
}
impl Data for Body { fn data(&self) -> Value { match self { Body::Alive(s) => s.data(), Body::Dead => Value::Null, Body::Unknown => json!("unknown") } } }
impl Data for Fighter { fn data(&self) -> Value { json!({ "kind": self.kind, "state": self.body.data(), "hits": self.hits.data() }) } }
impl Data for Fight {
    fn data(&self) -> Value {
        json!({
            "player": self.sides.player.data(), "monster": self.sides.monster.data(), "first": self.first.data(), "turn": self.turn.data(),
            "round": self.round.data(), "winner": self.winner.data(), "start": { "player": self.start.player.data(), "monster": self.start.monster.data() },
        })
    }
}
impl Data for Run { fn data(&self) -> Value { json!({ "healthy": self.healthy.data(), "now": self.now.data(), "pot": self.pot.data() }) } }
impl Data for Bound { fn data(&self) -> Value { match self { Bound::Real(x) => x.data(), Bound::Up(k, y) => json!([k, y.data()]) } } }
impl Data for Size { fn data(&self) -> Value { match self { Size::Exact(n) => n.data(), Size::Between(r) => json!({ "lo": r.lo.data(), "hi": r.hi.data() }) } } }
impl Data for Printable {
    fn data(&self) -> Value { match self { Printable::Whole(n) => n.data(), Printable::Tower { base, arrows, times } => json!({ "base": base, "arrows": arrows, "times": times.data() }) } }
}
impl Data for Change {
    fn data(&self) -> Value {
        match self {
            Change::Drop { left } => json!({ "type": "drop", "left": left.data() }),
            Change::Split { nuclei, into } => json!({ "type": "split", "nuclei": nuclei.data(), "into": into.data() }),
            Change::Pop { woke: None } => json!({ "type": "pop" }),
            Change::Pop { woke: Some((arms, nuclei)) } => json!({ "type": "pop", "woke": { "arms": arms.data(), "nuclei": nuclei.data() } }),
            Change::Add { n } => json!({ "type": "add", "n": n.data() }),
            Change::Multiply { into } => json!({ "type": "multiply", "into": into.data() }),
            Change::Spikes { spikes, into } => json!({ "type": "spikes", "spikes": spikes, "into": into.data() }),
            Change::Knot => json!({ "type": "knot" }),
            Change::Sprout { power, grew } => json!({ "type": "sprout", "power": power, "grew": grew.data() }),
            Change::Last => json!({ "type": "last" }),
        }
    }
}
impl Data for Event {
    fn data(&self) -> Value {
        match self {
            Event::Hit(Hit { by, on, round, kind, change }) => json!({ "type": "hit", "by": by.data(), "on": on.data(), "round": round.data(), "kind": kind, "change": change.data() }),
            // at_least is a lower bound that can be printed, when the exact number can't
            Event::Resolved(Resolved { winner, capped, length, ended }) => json!({
                "type": "resolved", "winner": winner.data(), "capped": capped, "at_least": length.as_ref().map(at_least).data(),
                "ended": ended.as_ref().map(|e| if *e == Ended::Crack { "crack" } else { "piece" }),
            }),
            Event::Over { winner } => json!({ "type": "over", "winner": winner.data() }),
        }
    }
}
impl Data for (Vec<Big>, Graft) {
    fn data(&self) -> Value { json!({ "trophy": self.0.data(), "added": self.1.added.data(), "cut": self.1.cut, "healed": self.1.healed }) }
}

// ---- and back

fn field<'a>(v: &'a Value, name: &str) -> Result<&'a Value> { v.get(name).ok_or_else(|| format!("{name} is missing.")) }
fn list<'a>(v: &'a Value, name: &str) -> Result<&'a Vec<Value>> { field(v, name)?.as_array().ok_or_else(|| format!("{name} should be a list.")) }
/// A whole number, 0 or more: 12, "12" or "12n".
pub fn count(v: &Value) -> Result<Big> {
    let text = match v { Value::String(s) => s.strip_suffix('n').unwrap_or(s).to_owned(), Value::Number(n) => n.to_string(), _ => String::new() };
    if text.is_empty() || text.len() > MOST_DIGITS || !text.bytes().all(|b| b.is_ascii_digit()) { return Err(format!("{:.40} is not a whole number.", v.to_string())); }
    text.parse().map_err(|_| "Not a whole number.".into())
}
pub fn counts(v: &Value) -> Result<Vec<Big>> { v.as_array().ok_or("Expected a list of whole numbers.")?.iter().map(count).collect() }
fn positive(n: Big, what: &str) -> Result<Big> { if n == Big::default() { Err(format!("{what} can't be 0.")) } else { Ok(n) } }
fn maybe<T>(v: &Value, read: impl Fn(&Value) -> Result<T>) -> Result<Option<T>> { if v.is_null() { Ok(None) } else { read(v).map(Some) } }

pub fn side(v: &Value) -> Result<Side> { match v.as_str() { Some("player") => Ok(Side::Player), Some("monster") => Ok(Side::Monster), _ => Err("A side is player or monster.".into()) } }

pub fn tree(v: &Value) -> Result<Tree> {
    let (healthy, whole) = (Tree::new(counts(field(v, "c")?)?)?, counts(field(v, "whole")?)?);
    if whole.len() > healthy.c.len() || whole.iter().zip(&healthy.c).any(|(w, c)| w > c) { return Err("A tree can't have more untouched pieces than pieces.".into()); }
    Ok(Tree { c: healthy.c, whole: crate::rules::tree::trim(whole) })
}
/// A fighter in the middle of a fight.
pub fn state(kind: &str, v: &Value) -> Result<State> {
    Ok(match kind {
        "stack" => State::Stack(Stack::new(count(field(v, "n")?)?)?),
        "cell" => {
            let mut cells: Vec<Group> = vec![];
            for g in list(v, "cells")? {
                let [hi, lo, n] = counts(g)?.try_into().map_err(|_| "A group of cells needs three numbers.")?;
                if lo > hi || cells.last().is_some_and(|last| last.lo <= hi) { return Err("The cells are out of order.".into()); }
                cells.push(Group { hi, lo, count: positive(n, "A number of cells")? });
            }
            if cells.is_empty() { return Err("A living cell monster needs a cell.".into()); }
            let outer = counts(field(v, "outer")?)?.into_iter().map(|b| positive(b, "Arms")).collect::<Result<_>>()?;
            State::Cell(Cell { arms: positive(count(field(v, "arms")?)?, "Arms")?, cells, freed: count(field(v, "freed")?)?, outer })
        }
        "dragon" => {
            let n = count(field(v, "n")?)?;
            let mut segs = vec![];
            for g in list(v, "segs")? {
                let k = g.get(0).and_then(Value::as_i64).ok_or("A dragon segment needs a number of spikes.")?;
                if k != ADD { Dragon::new(&[k], 1.into())?; }
                segs.push((k, positive(count(g.get(1).ok_or("A dragon segment needs a count.")?)?, "A number of segments")?));
            }
            if segs.is_empty() { return Err("A living dragon needs a segment.".into()); }
            if n == Big::default() && segs[0].0 != ADD { return Err("The dragon's n can only be 0 before an addition segment.".into()); }
            State::Dragon(Dragon { n, segs })
        }
        "tree" => State::Tree(tree(v)?),
        _ => return Err(format!("Unknown kind of fighter: {kind}")),
    })
}
/// A fresh fighter, such as {kind: "cell", arms: [10, 10], nuclei: 100}, or with a state, one that is already damaged.
pub fn fighter(v: &Value) -> Result<State> {
    let kind = field(v, "kind")?.as_str().unwrap_or_default();
    if let Some(s) = v.get("state") { return state(kind, s); }
    Ok(match kind {
        "stack" => State::Stack(Stack::new(count(field(v, "n")?)?)?),
        "cell" => {
            let arms = field(v, "arms")?;
            State::Cell(Cell::new(if arms.is_array() { counts(arms)? } else { vec![count(arms)?] }, count(field(v, "nuclei")?)?)?)
        }
        "dragon" => {
            let spikes = list(v, "spikes")?.iter().map(|k| k.as_i64().ok_or("Spikes are whole numbers.")).collect::<std::result::Result<Vec<_>, _>>()?;
            State::Dragon(Dragon::new(&spikes, v.get("n").map_or(Ok(1.into()), count)?)?)
        }
        "tree" => State::Tree(Tree::new(counts(field(v, "c")?)?)?),
        _ => return Err(format!("Unknown kind of fighter: {kind}")),
    })
}
pub fn fight(v: &Value) -> Result<Fight> {
    let one = |name: &str| -> Result<(Fighter, State)> {
        let f = field(v, name)?;
        let start_kind = field(f, "kind")?.as_str().unwrap_or_default();
        let start = state(start_kind, field(field(v, "start")?, name)?)?;
        let s = field(f, "state")?;
        let body = if s.is_null() { Body::Dead } else if s == "unknown" { Body::Unknown } else { Body::Alive(state(start_kind, s)?) };
        Ok((Fighter { kind: start.kind(), body, hits: maybe(field(f, "hits")?, count)? }, start))
    };
    let ((player, a), (monster, b)) = (one("player")?, one("monster")?);
    let f = Fight {
        sides: Pair { player, monster }, start: Pair { player: a, monster: b }, first: side(field(v, "first")?)?, turn: side(field(v, "turn")?)?,
        round: maybe(field(v, "round")?, |n| positive(count(n)?, "The round"))?, winner: maybe(field(v, "winner")?, side)?,
    };
    let alive = |s: Side| matches!(f.sides[s].body, Body::Alive(_));
    let fine = match f.winner {
        None => f.round.is_some() && [Side::Player, Side::Monster].iter().all(|&s| alive(s) && f.sides[s].hits.is_some()),
        Some(w) => f.sides[w.other()].body == Body::Dead && f.sides[w].body != Body::Dead,
    };
    if fine { Ok(f) } else { Err("The saved fight doesn't add up.".into()) }
}
pub fn run(v: &Value) -> Result<Run> {
    let r = Run { healthy: tree(field(v, "healthy")?)?, now: maybe(field(v, "now")?, tree)?, pot: vec![] };
    r.repot(counts(field(v, "pot")?)?)
}
/// Everything the screen needs to draw a fighter: its state, its kind, and for a tree its real shape (see Tree::shape), for
/// cells how many are alive. A dead one has kind "dead", and one nobody can describe has kind "unknown".
pub fn shown(body: &Body) -> Value {
    let Body::Alive(s) = body else { return json!({ "kind": if *body == Body::Dead { "dead" } else { "unknown" } }) };
    let mut v = s.data();
    v["kind"] = json!(s.kind());
    match s {
        State::Tree(t) => v["runs"] = t.shape().runs.data(),
        State::Cell(c) => v["living"] = c.living().data(),
        _ => {}
    }
    v
}
