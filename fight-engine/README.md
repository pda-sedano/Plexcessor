# Plexcessor fight engine

- `engine/` is the logic: rules, turns, modes, winner, state. It has no drawing, clock or page code, and a test fails if any creeps in.
  - `fight.js`: `createFight`, `strike`, `resolve`, `targets`, `save`, `load`. Pure functions; a fight is plain data.
  - `session.js`: Manual, Auto-turn and Auto-resolve. Call `tick(ms)`, listen with `on(event => ...)`.
  - `big.js`: proven upper and lower bounds for numbers too big to write, such as 3↑↑↑3. Only used when neither side's life fits in digits.
  - `rules/`: one file per kind of fighter. To add a monster, write its file and list it in `rules` in `fight.js`.
- `engine/run.js` is the tree between fights: carried damage, grafts, regrowing, and the pot limit. `engine/trophies.js` is the table of rewards, meant to be edited.
- Fights where the winner takes more than 10^150 hits use capped damage. That number and the late round (500) are `LIMITS` in `fight.js`.
- `page/` and `index.html` are the test page: drawing, words, buttons. It only reads state and events.
- `test/`: run `npm test` (Node 22 or later). It checks the tree against `../plexydra-sim/engine.js`, and the winners and leftover trees against `test/reference.json`, which came from the Python referee.

To open the page locally, run `python3 -m http.server` in this folder and go to http://localhost:8000.
