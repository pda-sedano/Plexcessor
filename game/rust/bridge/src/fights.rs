//! Fights and the player's tree. Functions that can be refused return "" when all is well, or the reason in words.
use godot::classes::Json;
use godot::prelude::*;
use logic::data::{self, Data};
use logic::fight::{Body, Fight, Side};
use logic::rules::{State, Tree};
use logic::session::{Event, Mode, Session};
use logic::{run::Run, trophies::trophy_for};
use serde_json::Value;

fn to_godot(v: &Value) -> Variant {
    match v {
        Value::Null => Variant::nil(),
        Value::Bool(b) => b.to_variant(),
        Value::Number(n) => n.as_i64().unwrap_or_default().to_variant(),
        // "12n" is how a big count is saved; Godot gets "12"
        Value::String(s) => s.strip_suffix('n').filter(|d| !d.is_empty() && d.bytes().all(|b| b.is_ascii_digit())).unwrap_or(s).to_variant(),
        Value::Array(a) => a.iter().map(to_godot).collect::<VarArray>().to_variant(),
        Value::Object(m) => m.iter().map(|(k, v)| (k.to_variant(), to_godot(v))).collect::<VarDictionary>().to_variant(),
    }
}
/// Settings chosen in Godot. Going through JSON text keeps this short; full precision keeps whole numbers whole.
fn from_godot(v: &Variant) -> logic::Result<Value> {
    serde_json::from_str(&Json::stringify(v).to_string()).map_err(|e| e.to_string())
}
fn dictionary(v: &Value) -> VarDictionary { to_godot(v).try_to().unwrap_or_default() }
fn said(r: logic::Result<()>) -> GString { r.err().map_or(GString::new(), |e| GString::from(&e)) }

/// The player's tree between fights, with its damage, grafts and pot.
#[derive(GodotClass)]
#[class(init, base = RefCounted)]
pub struct PlayerTree { run: Option<Run> }

const NO_TREE: &str = "Nothing has been planted yet.";
#[godot_api]
impl PlayerTree {
    /// Coefficients, smallest power first: [2, 0, 1] is ω² + 2. The tree must stay below the pot's ordinal.
    #[func]
    fn plant(&mut self, tree: VarArray, pot: VarArray) -> GString {
        said((|| {
            self.run = Some(Run::new(data::counts(&from_godot(&tree.to_variant())?)?, data::counts(&from_godot(&pot.to_variant())?)?)?);
            Ok(())
        })())
    }
    /// Undoes all damage.
    #[func]
    fn regrow(&mut self) { if let Some(r) = &mut self.run { r.regrow(); } }
    #[func]
    fn repot(&mut self, pot: VarArray) -> GString {
        said((|| {
            let pot = data::counts(&from_godot(&pot.to_variant())?)?;
            self.run = Some(self.run.clone().ok_or(NO_TREE)?.repot(pot)?);
            Ok(())
        })())
    }
    #[func]
    fn is_alive(&self) -> bool { self.run.as_ref().is_some_and(|r| r.now.is_some()) }
    /// {healthy, now, pot}. healthy and now can be drawn like the fighters in FightSession.state(); pot is coefficients.
    #[func]
    fn state(&self) -> VarDictionary {
        let Some(r) = &self.run else { return VarDictionary::new() };
        let shown = |t: Option<&Tree>| data::shown(&t.map_or(Body::Dead, |t| Body::Alive(State::Tree(t.clone()))));
        dictionary(&serde_json::json!({ "healthy": shown(Some(&r.healthy)), "now": shown(r.now.as_ref()), "pot": r.pot.data() }))
    }
    /// Bring a finished fight home. Returns {trophy, added, cut, healed}, or {} if there was none.
    #[func]
    fn finish(&mut self, session: Gd<FightSession>) -> VarDictionary {
        let session = session.bind();
        let (Some(run), Some(s)) = (&mut self.run, &session.session) else { return VarDictionary::new() };
        match run.finish(&s.fight) {
            Ok(home) => home.map_or(VarDictionary::new(), |h| dictionary(&h.data())),
            Err(e) => { godot_error!("{e}"); VarDictionary::new() }
        }
    }
    /// As text, for a save file.
    #[func]
    fn save(&self) -> GString { self.run.as_ref().map_or(GString::new(), |r| GString::from(&r.data().to_string())) }
    #[func]
    fn restore(&mut self, text: GString) -> GString {
        said(serde_json::from_str(&text.to_string()).map_err(|e| e.to_string()).and_then(|v| data::run(&v)).map(|r| self.run = Some(r)))
    }
}

/// One fight, with its turns and modes. Whoever owns the screen calls tick(ms). Functions that move the fight on return the
/// events that happened, in order: {type: "hit", by, on, round, kind, change}, {type: "resolved", ...}, {type: "over", winner}.
#[derive(GodotClass)]
#[class(init, base = RefCounted)]
pub struct FightSession { session: Option<Session> }

fn told(events: logic::Result<Vec<Event>>) -> VarArray {
    events.unwrap_or_else(|e| { godot_error!("{e}"); vec![] }).iter().map(|e| to_godot(&e.data())).collect()
}
#[godot_api]
impl FightSession {
    /// monster is {kind = "stack", n = 5}, {kind = "cell", arms = [10, 10], nuclei = 100} (outer layer first) or
    /// {kind = "dragon", spikes = [2, 1], n = 3}. first is "player" or "monster".
    #[func]
    fn begin(&mut self, tree: Gd<PlayerTree>, monster: VarDictionary, first: GString) -> GString {
        said((|| {
            let player = tree.bind().run.as_ref().ok_or(NO_TREE)?.now.clone().ok_or("Your tree is dead. It has to regrow first.")?;
            let (monster, first) = (data::fighter(&from_godot(&monster.to_variant())?)?, data::side(&Value::String(first.to_string()))?);
            self.session = Some(Session::new(Fight::new(State::Tree(player), monster, first)));
            Ok(())
        })())
    }
    /// Hit the monster in its default place. Does nothing unless can_strike().
    #[func]
    fn strike(&mut self) -> VarArray { self.session.as_mut().map_or(VarArray::new(), |s| told(s.strike(None))) }
    /// Hit a cell with this many nuclei.
    #[func]
    fn strike_at(&mut self, nuclei: GString) -> VarArray {
        let Some(s) = &mut self.session else { return VarArray::new() };
        told(data::count(&Value::String(nuclei.to_string())).and_then(|n| s.strike(Some(&n))))
    }
    #[func]
    fn tick(&mut self, ms: f64) -> VarArray { self.session.as_mut().map_or(VarArray::new(), |s| told(s.tick(ms))) }
    /// Jump to the end. No events means that the result can't be proven, and nothing changed.
    #[func]
    fn resolve(&mut self) -> VarArray { self.session.as_mut().map_or(VarArray::new(), |s| told(s.resolve())) }
    #[func]
    fn can_strike(&self) -> bool { self.session.as_ref().is_some_and(Session::can_strike) }
    #[func]
    fn is_auto(&self) -> bool { self.session.as_ref().is_some_and(|s| s.mode() == Mode::Auto) }
    #[func]
    fn set_auto(&mut self, auto: bool) { if let Some(s) = &mut self.session { s.set_mode(if auto { Mode::Auto } else { Mode::Manual }); } }
    #[func]
    fn set_speed(&mut self, turns_per_second: f64) { if let Some(Err(e)) = self.session.as_mut().map(|s| s.set_speed(turns_per_second)) { godot_error!("{e}"); } }
    /// What beating this monster is worth, as coefficients.
    #[func]
    fn trophy(&self) -> VarArray { self.session.as_ref().and_then(|s| trophy_for(&s.fight.start.monster)).map_or(VarArray::new(), |t| t.iter().map(|x| to_godot(&x.data())).collect()) }
    /// "player", "monster", or "" while the fight is on.
    #[func]
    fn winner(&self) -> GString {
        match self.session.as_ref().and_then(|s| s.fight.winner) { None => GString::new(), Some(Side::Player) => "player".into(), Some(Side::Monster) => "monster".into() }
    }
    /// {player, monster, round, hits: {player, monster}}. A fighter is its state with its kind ("tree", "stack",
    /// "cell", "dragon", "dead" or "unknown"). round and hits are null when they can't be written down.
    #[func]
    fn state(&self) -> VarDictionary {
        let Some(s) = &self.session else { return VarDictionary::new() };
        let (f, p, m) = (&s.fight, &s.fight.sides.player, &s.fight.sides.monster);
        dictionary(&serde_json::json!({
            "player": data::shown(&p.body), "monster": data::shown(&m.body), "round": f.round.data(),
            "hits": { "player": p.hits.data(), "monster": m.hits.data() },
        }))
    }
    /// As text, for a save file.
    #[func]
    fn save(&self) -> GString { self.session.as_ref().map_or(GString::new(), |s| GString::from(&s.fight.data().to_string())) }
    #[func]
    fn restore(&mut self, text: GString) -> GString {
        said(serde_json::from_str(&text.to_string()).map_err(|e| e.to_string()).and_then(|v| data::fight(&v)).map(|f| self.session = Some(Session::new(f))))
    }
}
