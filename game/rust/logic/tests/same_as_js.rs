//! Every answer must equal the JavaScript fight engine's and the Python referee's, digit for digit.
//! answers/js.json comes from tools/fight_answers.mjs, answers/python.json from fight-engine/test/reference.json.
//! To check a bigger file:  JS_ANSWERS=<file> cargo test --test same_as_js
use logic::Big;
use logic::big::{at_most, big};
use logic::data::{Data, count, counts, fight, fighter, run, side, state};
use logic::fight::{Body, Fight, Limits, Resolved, Side};
use logic::rules::{Rule, State, Tree, tree::Ended};
use logic::run::{Run, fit};
use logic::session::{Event, Mode, Session};
use logic::trophies::{matching, trophy_for};
use serde_json::{Value, json};
use std::sync::LazyLock;

static JS: LazyLock<Value> = LazyLock::new(|| {
    let file = std::env::var("JS_ANSWERS").unwrap_or(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/answers/js.json").into());
    serde_json::from_str(&std::fs::read_to_string(file).unwrap()).unwrap()
});
fn all(name: &str) -> &'static Vec<Value> { let v = JS[name].as_array().unwrap(); assert!(!v.is_empty()); v }

#[test]
fn fights_hit_by_hit_and_resolved() {
    for r in all("fights") {
        let mut f = Fight::new(fighter(&r["player"]).unwrap(), fighter(&r["monster"]).unwrap(), side(&r["first"]).unwrap());
        for h in r["hits"].as_array().unwrap() {
            let target = (!h["target"].is_null()).then(|| count(&h["target"]).unwrap());
            let mut got = Event::Hit(f.strike(target.as_ref()).unwrap()).data();
            got.as_object_mut().unwrap().remove("type");
            assert_eq!(got, h["change"], "{}", r["monster"]);
        }
        assert_eq!(f.data(), r["mid"]);
        assert_eq!(fight(&r["mid"]).unwrap(), f, "loading a save");
        if r["end"].is_null() { assert!(f.strike(None).is_err() && f.resolve(&Limits::default()).is_err()); continue; }
        let got = f.resolve(&Limits::default()).unwrap().map(|Resolved { winner, capped, length, ended }| json!({
            "winner": winner.data(), "capped": capped, "at_least": length.as_ref().map(logic::big::at_least).data(), "length": length.data(),
            "ended": ended.map(|e| if e == Ended::Crack { "crack" } else { "piece" }) }));
        assert_eq!(got.unwrap_or(Value::Null), r["end"]["event"], "{} against {}", r["player"], r["monster"]);
        assert_eq!(f.data(), r["end"]["fight"], "{} against {}", r["player"], r["monster"]);
        assert_eq!(fight(&r["end"]["fight"]).unwrap(), f, "loading a finished save");
    }
}
#[test]
fn life_bounds_and_skip() {
    for r in all("lives") {
        let (s, round, hits) = (fighter(&r["spec"]).unwrap(), count(&r["round"]).unwrap(), count(&r["hits"]).unwrap());
        assert_eq!(s.life(&round).data(), r["life"], "{}", r["spec"]);
        assert_eq!(s.bounds(&round).data(), r["bounds"], "{}", r["spec"]);
        let (left, used) = s.skip(&round, &hits);
        assert_eq!((left.data(), used.data()), (r["state"].clone(), r["used"].clone()), "{} after {hits} hits", r["spec"]);
    }
}
#[test]
fn trophies_and_who_lasts_longer() {
    for r in all("prizes") {
        let (s, o) = (fighter(&r["spec"]).unwrap(), fighter(&r["other"]).unwrap());
        assert_eq!(json!(at_most(&s.bounds(&big(1)).unwrap(), &o.bounds(&big(1)).unwrap())), r["less"]);
        assert_eq!(trophy_for(&s).data(), r["trophy"], "{}", r["spec"]);
        if r["match"] == "skip" { continue; }        // the JavaScript engine has no bounds for these
        assert_eq!(matching(&s).map_or(Value::Null, |(k, j)| json!({ "power": k, "pieces": big(j).data() })), r["match"], "{}", r["spec"]);
    }
    for r in all("fits") { assert_eq!(fit(&counts(&r["c"]).unwrap(), &counts(&r["t"]).unwrap(), &counts(&r["pot"]).unwrap()).data(), r["got"]); }
}
#[test]
fn whole_runs() {
    for r in all("runs") {
        let mut me = Run::new(counts(&r["c"]).unwrap(), counts(&r["pot"]).unwrap()).unwrap();
        for s in r["steps"].as_array().unwrap() {
            if s["heal"] == true { me.regrow(); }
            let mut f = Fight::new(State::Tree(me.now.clone().unwrap()), fighter(&s["monster"]).unwrap(), side(&s["first"]).unwrap());
            f.resolve(&Limits::default()).unwrap().unwrap();
            assert_eq!(me.finish(&f).unwrap().data(), s["home"], "{}", s["monster"]);
            assert_eq!(me.data(), s["run"]);
            assert_eq!(run(&s["run"]).unwrap(), me, "loading a save");
        }
    }
}
#[test]
fn modes_and_clock() {
    for r in all("sessions") {
        let m = &r["setup"];
        let mut s = Session::new(Fight::new(fighter(&m["player"]).unwrap(), fighter(&m["monster"]).unwrap(), side(&m["first"]).unwrap()));
        for d in r["did"].as_array().unwrap() {
            let x = d[1].as_f64().unwrap();
            let told = match d[0].as_str().unwrap() {
                "tick" => s.tick(x).unwrap(),
                "strike" => s.strike(None).unwrap(),
                "resolve" => s.resolve().unwrap(),
                "speed" => { s.set_speed(x).unwrap(); vec![] }
                mode => { s.set_mode(if mode == "auto" { Mode::Auto } else { Mode::Manual }); vec![] }
            };
            let told: Vec<Value> = told.iter().map(|e| match e { Event::Hit(h) => h.by.data(), other => other.data()["type"].clone() }).collect();
            assert_eq!(json!(told), d[2]);
        }
        assert_eq!(s.fight.data(), r["fight"]);
    }
}

#[test]
fn the_python_referee() {
    let py: Value = serde_json::from_str(include_str!("answers/python.json")).unwrap();
    let beast = |a: &Value, e: &Value| fighter(&if e.is_null() { json!({ "kind": "dragon", "spikes": a }) } else { json!({ "kind": "cell", "arms": a, "nuclei": e }) }).unwrap();
    for r in py["wins"].as_array().unwrap() {
        let (tree, monster) = (Tree::new(counts(&r[0]).unwrap()).unwrap(), beast(&r[1], &r[2]));
        if let Some(life) = r[4].as_str() { assert_eq!(format!("0x{:x}", monster.life(&big(1)).unwrap()), life, "{r}"); }
        for first in [Side::Player, Side::Monster] {
            let mut f = Fight::new(State::Tree(tree.clone()), monster.clone(), first);
            let want = if r[3] == "P" || r[3] == "tie" && first == Side::Player { Side::Player } else { Side::Monster };
            assert_eq!(f.resolve(&Limits::default()).unwrap().unwrap().winner, want, "{r}");
        }
    }
    // Damage after a win, capped or not. The lists hold hexadecimal numbers and may end in zeros.
    let hex = |v: &Value| Big::parse_bytes(&v.as_str().unwrap().as_bytes()[2..], 16).unwrap();
    let trimmed = |v: &Value| { let mut c: Vec<Big> = v.as_array().unwrap().iter().map(hex).collect(); while c.last() == Some(&big(0)) { c.pop(); } c };
    for r in py["damage"].as_array().unwrap() {
        let start = Tree { c: trimmed(&r[0][0]), whole: trimmed(&r[0][1]) };
        let mut f = Fight::new(State::Tree(start), beast(&r[1], &r[2]), Side::Player);
        let e = f.resolve(&Limits::default()).unwrap().unwrap();
        assert_eq!(e.winner == Side::Player, !r[3].is_null(), "{r}");
        if r[3].is_null() { continue; }
        let ended = match e.ended { None => "exact", Some(Ended::Crack) => "crack", Some(Ended::Piece { .. }) => "piece" };
        assert_eq!(ended, r[4], "{r}");
        assert_eq!(f.sides.player.body, Body::Alive(State::Tree(Tree { c: trimmed(&r[3][0]), whole: trimmed(&r[3][1]) })), "{r}");
    }
}
#[test]
fn states_survive_saving() {
    for r in all("lives") {
        let s = fighter(&r["spec"]).unwrap();
        assert_eq!(state(s.kind(), &s.data()).unwrap(), s);
    }
}
