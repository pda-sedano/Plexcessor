//! Checks that need no other version of the game.
use logic::big::{at_least, big};
use logic::data::{Data, fight, fighter, run, state};
use logic::fight::{Fight, Limits, Side};
use logic::plex::{LEAF, Plex};
use logic::rules::{Rule, State, Tree};
use logic::run::Run;
use logic::session::Session;
use serde_json::{Value, json};

fn made(v: Value) -> State { fighter(&v).unwrap() }
fn plant(c: &[i64]) -> State { State::Tree(Tree::new(c.iter().map(|&x| big(x)).collect()).unwrap()) }
fn chance(seed: &mut u64, n: usize) -> usize { *seed = *seed * 48271 % 2147483647; *seed as usize % n }

/// Build the actual tree from the shape a view would draw.
fn build(p: &mut Plex, s: &Tree) -> usize {
    let runs = s.shape().runs;
    let mut t = LEAF;
    for (i, r) in runs.iter().enumerate().rev() {
        if i < runs.len() - 1 { t = p.make(&[t as i32, 0], 0); }
        for _ in 0..u64::try_from(r).unwrap() { t = p.make(&[t as i32], 0); }
    }
    t
}
#[test]
fn a_hit_on_the_tree_is_one_step_of_the_plexydra_game() {
    let (mut p, mut positions, mut ended) = (Plex::default(), 0, 0);
    for code in 0..96 * 3 {
        let start = [1usize, 2, 5][code % 3];
        let code = code / 3;
        let mut s = Tree::new([code % 4, code / 4 % 4, code / 16 % 3, code / 48].map(|x| big(x as i64)).to_vec()).unwrap();
        let mut t = build(&mut p, &s);
        for r in start..start + 60 {
            let (next, step) = (s.hit(&big(r as i64), None).unwrap().0, p.step(t, r));
            assert_eq!(next.is_none(), step.is_none());
            let (Some(next), Some(step)) = (next, step) else { ended += 1; break };
            if next.c.iter().any(|x| *x > big(3000)) { break; }
            (s, t) = (next, step);
            assert_eq!(build(&mut p, &s), t);
            positions += 1;
        }
    }
    println!("{positions} positions, {ended} games to the end");
    assert!(positions > 2000 && ended > 20);
}
#[test]
fn skipping_and_resolving_equal_playing_every_turn() {
    let (mut seed, mut fights) = (7, 0);
    while fights < 3000 {
        let r = &mut |n| chance(&mut seed, n);
        let monster = match r(4) {
            0 => json!({ "kind": "stack", "n": 1 + r(40) }),
            1 => json!({ "kind": "cell", "arms": [1 + r(4)], "nuclei": r(5) }),
            2 => json!({ "kind": "cell", "arms": [1 + r(3), 1 + r(2)], "nuclei": r(4) }),
            _ => json!({ "kind": "dragon", "spikes": (0..=r(3)).map(|_| r(3)).collect::<Vec<_>>() }),
        };
        let mut f = Fight::new(plant(&[r(8) as i64, r(5) as i64, r(4) as i64]), made(monster), if r(2) == 0 { Side::Player } else { Side::Monster });
        for _ in 0..r(12) { if f.winner.is_none() { f.strike(None).unwrap(); } }
        if f.winner.is_some() || f.sides.monster.state().unwrap().life(&big(1)).is_none_or(|l| l > big(9000)) { continue; }
        let mut quick = f.clone();
        quick.resolve(&Limits::default()).unwrap().unwrap();
        while f.winner.is_none() { f.strike(None).unwrap(); }
        assert_eq!(quick, f);
        fights += 1;
    }
}
#[test]
fn known_answers() {
    let life = |s: &State| s.life(&big(1)).unwrap();
    assert_eq!([life(&plant(&[0, 1])), life(&plant(&[0, 0, 1])), life(&plant(&[0, 0, 2]))], [big(4), big(32), big(8192)]);
    let googol = made(json!({ "kind": "cell", "arms": 10, "nuclei": 100 }));
    assert_eq!(life(&googol), (big(10).pow(101) - 1) / 9);
    for (pieces, winner) in [(2, Side::Monster), (3, Side::Player)] {
        assert_eq!(Fight::new(plant(&[0, 0, pieces]), googol.clone(), Side::Player).resolve(&Limits::default()).unwrap().unwrap().winner, winner);
    }
    let least = |v| at_least(&made(v).bounds(&big(1)).unwrap()).data();
    assert_eq!(least(json!({ "kind": "cell", "arms": [10, 10], "nuclei": 100 })), json!({ "base": 10, "arrows": 1, "times": format!("1{}n", "0".repeat(100)) }));
    // three segments of 2 spikes: 3 (3 arrows) 3
    assert_eq!(least(json!({ "kind": "dragon", "spikes": [2, 2, 2] })), json!({ "base": 3, "arrows": 2, "times": "7625597484987n" }));
}
#[test]
fn ties_go_to_whoever_struck_first() {
    for first in [Side::Player, Side::Monster] {
        let mut f = Fight::new(plant(&[4]), made(json!({ "kind": "stack", "n": 5 })), first);
        assert_eq!(f.resolve(&Limits::default()).unwrap().unwrap().winner, first);
    }
}
#[test]
fn an_unprovable_fight_is_never_guessed() {
    let mut f = Fight::new(plant(&[0, 0, 0, 5]), plant(&[0, 0, 0, 5]), Side::Player);
    let before = f.clone();
    assert_eq!(f.resolve(&Limits::default()), Ok(None));
    assert_eq!(f, before);
}
#[test]
fn the_biggest_monsters_and_trees_allowed_are_no_trouble() {
    let mut top = vec![0; 99];
    top.push(2);
    for m in [json!({ "kind": "dragon", "spikes": [100, 100], "n": 3 }), json!({ "kind": "cell", "arms": vec![9; 100], "nuclei": 500 }), json!({ "kind": "dragon", "spikes": [2], "n": 1 })] {
        let mut f = Fight::new(plant(&top), made(m), Side::Player);
        f.strike(None).unwrap();
        f.resolve(&Limits::default()).unwrap();
    }
    assert!(fighter(&json!({ "kind": "dragon", "spikes": [101] })).is_err());
}

/// Swap parts of a save for nonsense. Loading must refuse it or give something that can be played; it must never crash.
#[test]
fn damaged_saves_never_crash() {
    fn spots(v: &Value, at: String, out: &mut Vec<String>) {
        match v {
            Value::Object(m) => m.iter().for_each(|(k, v)| spots(v, format!("{at}/{k}"), out)),
            Value::Array(a) => a.iter().enumerate().for_each(|(i, v)| spots(v, format!("{at}/{i}"), out)),
            _ => {}
        }
        out.push(at);
    }
    let junk = [Value::Null, json!("0n"), json!("1n"), json!("-5n"), json!("99999999999999999999999n"), json!([]), json!({}), json!(7), json!("unknown"), json!(["0n"]), json!(-1), json!("tree")];
    let (mut refused, mut played) = (0, 0);
    for m in [json!({ "kind": "stack", "n": 9 }), json!({ "kind": "cell", "arms": [2, 3], "nuclei": 3 }), json!({ "kind": "dragon", "spikes": [2, 0, 1], "n": 3 })] {
        let mut f = Fight::new(plant(&[1, 2, 3]), made(m), Side::Player);
        for _ in 0..7 { f.strike(None).unwrap(); }
        let good = f.data();
        let mut all = vec![];
        spots(&good, String::new(), &mut all);
        for (path, bad) in all.iter().flat_map(|p| junk.iter().map(move |j| (p, j))) {
            let mut v = good.clone();
            *v.pointer_mut(path).unwrap() = bad.clone();
            let Ok(f) = fight(&v) else { refused += 1; continue };
            let mut s = Session::new(f);
            for _ in 0..3 { let _ = s.strike(None); let _ = s.tick(600.); }
            let _ = s.resolve();
            played += 1;
        }
    }
    let good = Run::new(vec![big(3), big(1)], vec![big(0), big(0), big(1)]).unwrap().data();
    let mut all = vec![];
    spots(&good, String::new(), &mut all);
    for (path, bad) in all.iter().flat_map(|p| junk.iter().map(move |j| (p, j))) {
        let mut v = good.clone();
        *v.pointer_mut(path).unwrap() = bad.clone();
        if let Ok(mut r) = run(&v) { let _ = r.graft(&[big(1), big(2)]); }
    }
    println!("{refused} refused, {played} played");
    assert!(refused > 500 && played > 50);
    assert!(state("tree", &json!({ "c": ["1n"], "whole": ["2n"] })).is_err());
}
/// The rules must stay apart from the screen: no clock, no randomness, no Godot.
#[test]
fn the_logic_knows_nothing_about_time_chance_or_godot() {
    fn look(dir: &std::path::Path) {
        for e in std::fs::read_dir(dir).unwrap().map(|e| e.unwrap().path()) {
            if e.is_dir() { look(&e); continue; }
            let code: String = std::fs::read_to_string(&e).unwrap().lines().filter(|l| !l.trim_start().starts_with("//")).collect();
            for word in ["std::time", "Instant", "rand::", "godot", "std::thread", "println!"] { assert!(!code.contains(word), "{} uses {word}", e.display()); }
        }
    }
    look(std::path::Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/src")));
}
