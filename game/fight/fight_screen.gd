class_name FightScreen
extends PanelContainer
## One fight on screen, with a row of settings to choose the next one. FightSession and PlayerTree (Rust) do all the deciding;
## this shows what they say and passes on clicks and time.

signal closed
const SPEEDS := [1, 2, 4, 8, 15, 30, 60, 125, 250, 500, 1000, 5000, 20000]
# name, then the settings it shows
const MONSTERS := {
	"Totem": ["heads"],
	"Paramecium": ["arms", "nuclei"],
	"Knuth's dragon": ["spikes", "n"],
	"Googol": [],
	"Googolplex": [],
}
const POTS := [[0, 0, 1], [0, 0, 4], [0, 0, 0, 1], [0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]]
var tree := PlayerTree.new()
var session := FightSession.new()
var _name := ""
var _resolved := {}
var _me := FighterView.new()
var _it := FighterView.new()
var _me_text := Look.label("", 16)
var _it_text := Look.label("", 16)
var _title := Look.label("", 26)
var _said := Look.label("", 18)
var _hit: Button
var _auto: Button
var _resolve: Button
var _again: Button
var _speed := HSlider.new()
var _speed_text := Look.label("", 16)
var _monster := OptionButton.new()
var _pot := OptionButton.new()
var _first := OptionButton.new()
var _fields := {}                  # name: LineEdit
var _rows := {}                    # name: the box around it


func _ready() -> void:
	var all := VBoxContainer.new()
	add_child(all)
	_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	all.add_child(_title)
	var ring := HBoxContainer.new()
	ring.size_flags_vertical = SIZE_EXPAND_FILL
	all.add_child(ring)
	for side: Array in [[_me, _me_text], [_it, _it_text]]:
		var col := VBoxContainer.new()
		col.size_flags_horizontal = SIZE_EXPAND_FILL
		ring.add_child(col)
		side[0].size_flags_vertical = SIZE_EXPAND_FILL
		col.add_child(side[0])
		_wrap(side[1], 66)
		col.add_child(side[1])
	_wrap(_said, 50)
	all.add_child(_said)
	var bar := _flow(all)
	_hit = Look.button("Attack", func() -> void: _tell(session.strike()), true)
	_auto = Look.button("Auto-turn", func() -> void: session.set_auto(not session.is_auto()); _show())
	_resolve = Look.button("Auto-resolve", _jump)
	for b: Button in [_hit, _auto, _resolve]:
		bar.add_child(b)
	_speed.max_value = SPEEDS.size() - 1
	_speed.value = 2
	_speed.custom_minimum_size = Vector2(150, 44)
	_speed.value_changed.connect(func(_v: float) -> void: _set_speed())
	bar.add_child(_speed)
	bar.add_child(_speed_text)
	bar.add_child(Look.button("Back to the meadow", closed.emit))
	_build_settings(_flow(all))
	_it.aimed.connect(func(k: String) -> void: _tell(session.strike_at(k) if k else session.strike()))
	_start_over()


func _wrap(l: Label, high: float) -> void:
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size.y = high


func _flow(to: Control) -> HFlowContainer:
	var f := HFlowContainer.new()
	f.alignment = FlowContainer.ALIGNMENT_CENTER
	to.add_child(f)
	return f


func _setting(to: Control, text: String, box: Control) -> Control:
	var row := HBoxContainer.new()
	row.add_child(Look.label(text, 16))
	row.add_child(box)
	to.add_child(row)
	return row


func _build_settings(to: Control) -> void:
	for m: String in MONSTERS:
		_monster.add_item(m)
	_monster.item_selected.connect(func(_i: int) -> void: _show_fields())
	_setting(to, "Next monster", _monster)
	for f: Array in [["heads", "Heads", "5"], ["arms", "Flagella, outer layer first", "2, 3"], ["nuclei", "Nuclei", "2"], ["spikes", "Spikes, left to right", "1"], ["n", "Starting n", "3"], ["tree", "New tree, plain knots first", "3, 1"]]:
		var e := LineEdit.new()
		e.text = f[2]
		e.custom_minimum_size.x = 96
		_fields[f[0]] = e
		_rows[f[0]] = _setting(to, f[1], e)
	for p: Array in POTS:
		_pot.add_item(Words.ordinal(p.map(func(x: int) -> String: return str(x))))
	_pot.select(4)
	_setting(to, "Pot holds trees below", _pot)
	_first.add_item("You")
	_first.add_item("Monster")
	_setting(to, "First strike", _first)
	_again = Look.button("Next fight", func() -> void: _begin())
	to.add_child(_again)
	to.add_child(Look.button("Regrow and fight", func() -> void: tree.regrow(); _begin()))
	to.add_child(Look.button("New tree and fight", _start_over))
	_show_fields()


func _show_fields() -> void:
	for f: String in _rows:
		_rows[f].visible = f == "tree" or f in MONSTERS[_monster.get_item_text(_monster.selected)]


# Every number typed into a setting, in order.
func _typed(field: String) -> Array:
	var out := []
	for part in _fields[field].text.replace(",", " ").split(" ", false):
		if part.is_valid_int() and part.length() < 10:
			out.append(absi(int(part)))
	return out if out else [1]


func _spec() -> Dictionary:
	match _monster.get_item_text(_monster.selected):
		"Totem": return {kind = "stack", n = _typed("heads")[0]}
		"Paramecium": return {kind = "cell", arms = _typed("arms"), nuclei = _typed("nuclei")[0]}
		"Knuth's dragon": return {kind = "dragon", spikes = _typed("spikes"), n = _typed("n")[0]}
		"Googol": return {kind = "cell", arms = [10], nuclei = 100}
	return {kind = "cell", arms = [10, 10], nuclei = 100}


func _start_over() -> void:
	var next := PlayerTree.new()
	var problem := next.plant(_typed("tree"), POTS[_pot.selected])
	if problem:
		_said.text = problem
		return
	tree = next
	_begin()


func _begin() -> void:
	var next := FightSession.new()
	var problem := tree.repot(POTS[_pot.selected])
	if not problem:
		problem = next.begin(tree, _spec(), "monster" if _first.selected else "player")
	if problem:
		_said.text = problem
		return
	session = next
	_name = _monster.get_item_text(_monster.selected)
	_resolved = {}
	_set_speed()
	_said.text = "The monster strikes first." if _first.selected else "Your turn. Press Attack, or click the monster."
	_show()


func _set_speed() -> void:
	session.set_speed(SPEEDS[int(_speed.value)])
	_speed_text.text = Words.count(SPEEDS[int(_speed.value)], "turn") + " a second"


func _jump() -> void:
	var events := session.resolve()
	if not events and not session.winner():
		_said.text = "This fight is too close to prove who wins."
	_tell(events)


# Show what happened. Only the last hit of a batch is worth words.
func _tell(events: Array) -> void:
	if not events:
		return
	for e: Dictionary in events:
		if e.type == "resolved":
			_resolved = e
		elif e.type == "over":
			_come_home(e.winner)
	var last: Dictionary = events[-1]
	if last.type == "hit":
		_said.text = Words.change(last)
		if _speed.value <= 3 or not session.is_auto():
			(_me if last.on == "player" else _it).flinch()
	_show()


func _come_home(winner: String) -> void:
	var state := session.state()
	var home := tree.finish(session)
	_said.text = Words.ending(state, winner, _resolved)
	_said.text += Words.spoils(home, state.player.c) if winner == "player" else " Your tree can regrow for another try."


func _show() -> void:
	var state := session.state()
	var over := session.winner() != ""
	var run := tree.state()
	_me.state = run.now if over else state.player
	_it.state = state.monster
	_title.text = "Your tree against: %s. %s" % [_name, "More rounds than digits can write" if state.round == null else "Round " + Words.num(state.round)]
	_me_text.text = "%s\nFully grown: %s" % [Words.about(state.player), Words.ordinal(run.healthy.c)]
	if over and tree.is_alive():
		_me_text.text = "After the fight and graft: %s\nFully grown: %s" % [Words.ordinal(run.now.c), Words.ordinal(run.healthy.c)]
	_it_text.text = "%s\nTrophy: %s" % [Words.about(state.monster), Words.ordinal(session.trophy())]
	_auto.text = "Stop auto-turn" if session.is_auto() else "Auto-turn"
	_hit.disabled = not session.can_strike()
	_auto.disabled = over
	_resolve.disabled = over
	_again.disabled = not over or not tree.is_alive()


func _process(dt: float) -> void:
	if is_visible_in_tree() and not _me.is_busy() and not _it.is_busy():
		_tell(session.tick(minf(dt, .1) * 1000))
