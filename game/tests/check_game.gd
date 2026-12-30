extends SceneTree
## Checks that Godot and the Rust rules understand each other.   godot --headless --path . -s tests/check_game.gd
## The rules themselves are tested in rust/logic: cd rust && cargo test
var _bad := 0


func check(what: String, ok: bool) -> void:
	if not ok:
		_bad += 1
	print("ok    " if ok else "WRONG ", what)


func _init() -> void:
	var tree := PlayerTree.new()
	check("plants a tree", tree.plant([0, 0, 3], [0, 0, 0, 0, 0, 0, 1]) == "")
	var s := FightSession.new()
	check("starts Googol", s.begin(tree, {kind = "cell", arms = [10], nuclei = 100}, "player") == "")
	check("refuses a wrong monster in words", FightSession.new().begin(tree, {kind = "cell", arms = [0], nuclei = 1}, "player") != "")
	check("refuses an unknown monster", FightSession.new().begin(tree, {kind = "cat"}, "player") != "")
	var e: Array = s.strike_at("100")
	check("a hit splits the cell", e.size() == 1 and e[0].change == {type = "split", nuclei = "100", into = "10"})
	check("no second hit out of turn", s.strike().is_empty() and not s.can_strike())
	check("the monster waits, then answers", s.tick(499).is_empty() and s.tick(1).size() == 1)
	var half := s.save()
	e = s.resolve()
	check("ω²·3 beats Googol", s.winner() == "player" and e.size() == 2 and e[1] == {type = "over", winner = "player"})
	var state: Dictionary = s.state()
	check("in exactly (10¹⁰¹ - 1) / 9 hits", state.hits.monster == "1".repeat(101) and state.monster.kind == "dead")
	check("which leaves ω·1728 and a 100-digit number", state.player.c.size() == 2 and state.player.c[1] == "1728" and state.player.c[0].length() == 100)
	var again := FightSession.new()
	check("a saved fight carries on the same", again.restore(half) == "" and again.resolve() == e and again.state() == state)
	check("a broken save is refused", again.restore(half.replace("cells", "bells")) != "" and again.restore("{") != "")
	var home: Dictionary = tree.finish(s)
	check("the trophy is ω²", home.trophy == ["0", "0", "1"] and tree.state().healthy.c == ["0", "0", "4"])
	var copy := PlayerTree.new()
	check("a saved tree comes back", copy.restore(tree.save()) == "" and copy.state() == tree.state())
	print(Words.ending(state, "player", e[0]))
	tree.plant([0, 0, 4], [0, 0, 0, 0, 0, 0, 1])
	s.begin(tree, {kind = "cell", arms = [10, 10], nuclei = 100}, "player")
	e = s.resolve()
	check("ω²·4 beats Googolplex, with capped damage", s.winner() == "player" and e[0].capped and s.state().round == null)
	print(Words.ending(s.state(), "player", e[0]))
	tree.plant([0, 0, 0, 5], [0, 0, 0, 0, 1])
	s.begin(tree, {kind = "dragon", spikes = [3, 3, 3], n = 1}, "monster")
	e = s.resolve()
	check("a huge dragon wins, and nobody pretends to know its state", s.winner() == "monster" and s.state().monster == {kind = "unknown"} and tree.finish(s) == {} and not tree.is_alive())
	check("counting down in digits", FighterView._one_less("1" + "0".repeat(30)) == "9".repeat(30) and FighterView._one_less("5") == "4")
	print("%d wrong" % _bad)
	quit(1 if _bad else 0)
