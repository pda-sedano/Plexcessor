# Plexcessor
The game itself: Godot 4.8 for everything you see, Rust for the rules.

## First time
1. Install [Godot 4.8](https://godotengine.org/download), the standard version (not .NET).
2. Build the Rust part. From this folder: `./tools/build.sh`. The first build takes a few minutes, later ones take seconds. On a Mac it needs Apple's command line tools (`xcode-select --install`).
3. Open `project.godot` in Godot and press Play.

After changing anything in `rust/`, run `./tools/build.sh` again. If Godot doesn't notice the new version, restart it.

## Where things are
- `rust/logic/`: every rule. Knows nothing about Godot, time or drawing, and a test fails if that changes.
  - `fight.rs` turns, winner, auto-resolve. `session.rs` Manual and Auto-turn. `run.rs` the tree between fights: damage, grafts, pot.
  - `rules/` one file per kind of fighter. `trophies.rs` what each monster is worth.
  - `big.rs` proven bounds for numbers too big to write. `data.rs` saving and loading.
  - `plex.rs` and `zoom.rs` the endless tree and which of its branches are on screen.
- `rust/bridge/`: hands the rules to Godot as the classes `FightSession`, `PlayerTree`, `Plex` and `ZoomCore`. Big counts arrive in GDScript as strings of digits.
- `main/`: `start` checks that the Rust part is there, then opens `world`, where you walk around.
- `levels/`: levels, made in Godot's own editor. `player/`: how the Climber moves (`player.gd`) and looks (`climber_look.gd`).
- `fight/`: the fight screen, its placeholder drawings and its words. `tree/`: draws the endless tree. `ui/`: colours, fonts, buttons.

The map, shop and Googolonomicon can each get their own folder and scene beside these.

**A new monster** needs a file in `rust/logic/src/rules/`, a line in `rules/mod.rs`, its saving and loading in `data.rs`, a trophy in `trophies.rs`, and a drawing and words in `fight/`. Rust won't compile until most of these are there.

## Tests
- `cd rust && cargo test -p logic`: the rules, against saved answers from the JavaScript fight engine and the Python referee.
- `godot --headless --path . -s tests/check_game.gd`: Godot and the rules understand each other. On a Mac, `godot` is `/Applications/Godot.app/Contents/MacOS/Godot`.
- `node tools/fight_answers.mjs ../fight-engine answers.json 2500 7`, then `JS_ANSWERS=<full path to answers.json> cargo test -p logic --test same_as_js`: a new, bigger batch.

## Web version
Needs, once:
- In Godot: Editor > Manage Export Templates > Download.
- `rustup toolchain install nightly-2026-12-29 -c rust-src -t wasm32-unknown-emscripten`
- [Emscripten](https://emscripten.org/docs/getting_started/downloads.html) 6.0.12, the version Godot 4.8 was built with. Activate it in the terminal you use.

Then `GODOT=/Applications/Godot.app/Contents/MacOS/Godot ./tools/export_web.sh`. The result is in `build/web` and needs no special server settings.

Keep godot-rust at 0.5.5 (`rust/bridge/Cargo.toml`): 0.5.6 doesn't compile for the web.
