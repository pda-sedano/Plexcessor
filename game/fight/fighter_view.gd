class_name FighterView
extends Control
## Draws one fighter from its state, with a small shake for a hit. Placeholder drawings. It never decides anything.

signal aimed(nuclei: String)              # "" when the click wasn't on a cell
const INK := Color("1d1a1c")
const FACES: Array[Color] = [Color("e9b44c"), Color("58a39b"), Color("fbf1da"), Color("e07a56"), Color("b7c779")]
const PAGE := Vector2(400, 440)           # everything is drawn on a page this big, then scaled to fit
var state := {kind = "dead"}: set = _set_state
var _shake := 0.0
var _cells: Array = []                    # [Rect2 on the page, nuclei] of each cell drawn


func _set_state(s: Dictionary) -> void:
	state = s
	queue_redraw()


func flinch() -> void:
	_shake = .26


func is_busy() -> bool:
	return _shake > 0


func _process(dt: float) -> void:
	if _shake > 0:
		_shake = maxf(0, _shake - dt)
		queue_redraw()


func _page() -> Transform2D:
	var z := minf(size.x / PAGE.x, size.y / PAGE.y)
	return Transform2D(0, Vector2(z, z), 0, (size - PAGE * z) / 2 + Vector2(sin(_shake * 50) * 40 * _shake, 0))


func _gui_input(e: InputEvent) -> void:
	if e is InputEventMouseButton and e.pressed and e.button_index == MOUSE_BUTTON_LEFT:
		var at: Vector2 = _page().affine_inverse() * e.position
		for c: Array in _cells:
			if c[0].has_point(at):
				aimed.emit(c[1])
				return
		aimed.emit("")


func _draw() -> void:
	draw_set_transform_matrix(_page())
	_cells.clear()
	match state.kind:
		"dead": _text(PAGE / 2, "Dead", 28)
		"unknown": _text(PAGE / 2, "Still alive", 28)
		"tree": _draw_tree()
		"stack": _draw_stack()
		"cell": _draw_cells()
		"dragon": _draw_dragon()


# ---- pens

func _text(at: Vector2, s: String, px := 18, centred := true) -> void:
	var font := get_theme_font("font", "Label")
	var w := font.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
	draw_string(font, at - Vector2(w / 2 if centred else 0.0, 0), s, HORIZONTAL_ALIGNMENT_LEFT, -1, px, INK)


func _shape(pts: PackedVector2Array, fill: Color, w := 3.0) -> void:
	draw_colored_polygon(pts, fill)
	pts.append(pts[0])
	draw_polyline(pts, INK, w, true)


func _oval(at: Vector2, r: Vector2, fill: Color, w := 3.0) -> void:
	var pts := PackedVector2Array()
	for i in 32:
		pts.append(at + Vector2.from_angle(i * TAU / 32) * r)
	_shape(pts, fill, w)


func _box(r: Rect2, fill: Color, w := 3.0) -> void:
	draw_rect(r, fill)
	draw_rect(r, INK, false, w)


func _arms(at: Vector2, r: Vector2, arms: int, long: float) -> void:
	for a in arms:
		var u := Vector2.from_angle(-PI + (a + .5) / arms * TAU)
		var b := at + u * r
		draw_polyline(PackedVector2Array([b, b + (u * .5 + u.orthogonal() * .25) * long, b + u * long]), INK, 2.5, true)


# Two short strokes that say something was left out.
func _gap(at: Vector2) -> void:
	for y: int in [0, -9]:
		draw_line(at + Vector2(-14, 3 + y), at + Vector2(14, -3 + y), INK, 2.5, true)


# ---- fighters

# The real shape from the root up: runs of single-child knots, with a fork (one branch a bare leaf) between runs. Every knot
# is drawn when a run has at most 7. A longer run is drawn broken, with its exact length beside the gap.
func _draw_tree() -> void:
	var runs: Array = state.runs
	var rows := runs.size()
	for r: String in runs:
		rows += 4 if Words.few(r, 7) > 7 else int(r)
	var foot := Vector2(200, 350)
	var h := minf(30, 300.0 / rows)
	var at := foot
	var knots: Array[Vector2] = []
	var leaves: Array = []
	var i := 0
	for j in runs.size():
		var many := Words.few(runs[j], 7)
		for k in 4 if many > 7 else many:
			knots.append(at)
			i += 1
			var to := Vector2(200 + sin(i * 1.1) * 9, at.y - h)
			if many > 7 and k == 1:
				_gap(at.lerp(to, .5) + Vector2(0, 4))
				_text(Vector2(232, at.y - h / 2 + 6), "run of " + Words.count(runs[j], "knot"), 18, false)
			else:
				draw_line(at, to, INK, 5, true)
			at = to
		if j < runs.size() - 1:
			knots.append(at)
			var tip := at + Vector2(34, -minf(16, h))
			draw_line(at, tip, INK, 4, true)
			leaves.append([tip, .7])
			i += 1
			var to := Vector2(200 + sin(i * 1.1) * 9, at.y - h)
			draw_line(at, to, INK, 5, true)
			at = to
	leaves.append([at, -.35])
	var z := minf(1, h / 12)                     # smaller knots in a crowded tree
	for k in knots:
		draw_circle(k, 5 * z, INK, true, -1, true)
		draw_circle(k, 3.4 * z, Color("7b4b2a"), true, -1, true)
	for l: Array in leaves:
		var pts := PackedVector2Array()
		for q: Vector2 in [Vector2(0, 0), Vector2(-8, -8), Vector2(-8, -17), Vector2(0, -28), Vector2(8, -17), Vector2(8, -8)]:
			pts.append(l[0] + q.rotated(l[1]))
		_shape(pts, Color("6fae3a"), 2.5)
	_shape(PackedVector2Array([Vector2(164, 368), Vector2(172, 424), Vector2(228, 424), Vector2(236, 368)]), Color("d9754a"))
	_box(Rect2(157, 350, 86, 18), Color("e88a5c"))
	for x: int in [188, 212]:
		_oval(Vector2(x, 388), Vector2(6, 6), Color.WHITE, 2)
		draw_circle(Vector2(x + 1, 389), 2.5, INK)
	draw_arc(Vector2(200, 398), 9, .3, PI - .3, 12, INK, 3, true)


# A totem of heads. Up to 11 are drawn; with more, the gap says how many are missing.
func _draw_stack() -> void:
	var many := Words.few(state.n, 11)
	var y := 408.0
	draw_line(Vector2(186, 408), Vector2(186, 424), INK, 5)
	draw_line(Vector2(214, 408), Vector2(214, 424), INK, 5)
	for i in mini(many, 11):
		if many > 11 and i == 6:
			_gap(Vector2(200, y - 8))
			_text(Vector2(236, y - 6), "%s heads in all, 11 drawn" % Words.num(state.n), 16, false)
			y -= 26
		_shape(PackedVector2Array([Vector2(179, y - 31), Vector2(221, y - 31), Vector2(222, y - 1), Vector2(178, y - 1)]), FACES[i % 5])
		for x: int in [-8, 8]:
			if i % 2:
				_oval(Vector2(200 + x, y - 20), Vector2(4, 4), Color.WHITE, 2)
			else:
				draw_line(Vector2(200 + x * 1.6, y - 23), Vector2(200 + x * .5, y - 19), INK, 3, true)
		draw_line(Vector2(191, y - 9), Vector2(209, y - 9), INK, 2.5, true)
		y -= 31 if many > 9 else 34
	_shape(PackedVector2Array([Vector2(182, y), Vector2(178, y - 20), Vector2(190, y - 9), Vector2(200, y - 24), Vector2(210, y - 9), Vector2(222, y - 20), Vector2(218, y)]), Color("ffb000"))


# One picture per living cell, up to 24, those with most nuclei first. The exact total is printed when there are more.
# Sleeping outer layers are drawn as shells around them, up to 4.
func _draw_cells() -> void:
	var list: Array[String] = []
	for g: Array in state.cells:
		var k: String = g[0]
		while list.size() < 24:
			for i in Words.few(g[2], 24):
				if list.size() < 24:
					list.append(k)
			if k == g[1]:
				break
			k = _one_less(k)
	var shells := mini(state.outer.size(), 4)
	for i in range(shells - 1, -1, -1):
		var r := 1.1 - (shells - i) * .1
		_arms(Vector2(200, 200), Vector2(172, 165) * r, Words.few(state.outer[i], 40), 24)
		_oval(Vector2(200, 200), Vector2(172, 165) * r, Color("f3b7a0") if i % 2 else Color("c9e6c1"))
	var room := Vector2(390, 380) if not shells else Vector2(344, 330) * (1.1 - shells * .1) * .72
	var n := list.size()
	var cols := 1 if n < 2 else 2 if n < 7 else 3 if n < 13 else 4
	var rows := ceili(float(n) / cols)
	var box := Vector2(room.x / cols, minf(room.x / cols * .8, room.y / rows))
	var z := minf(minf(box.x / 134, box.y / 100), 2.2)
	var base := _page()
	for i in n:
		var at := Vector2(200 - room.x / 2 + box.x * (i % cols + .5), 200 + box.y * (i / cols + .5 - rows / 2.0))
		_cells.append([Rect2(at - box / 2, box), list[i]])
		draw_set_transform_matrix(base * Transform2D(0, Vector2(z, z), 0, at))
		_blob(list[i])
	draw_set_transform_matrix(base)
	var notes := PackedStringArray()
	if Words.few(state.living, 24) > 24:
		notes.append("Showing 24 of %s cells" % Words.num(state.living))
	if state.outer.size() > 4:
		notes.append("Showing 4 of %d outer layers" % state.outer.size())
	_text(Vector2(200, 434), ". ".join(notes))


# Subtracts 1 from a string of digits. Drawing needs it for at most 24 cells, so there is no need to ask Rust.
static func _one_less(n: String) -> String:
	if n.length() < 18:
		return str(int(n) - 1)
	var i := n.length() - 1
	while n[i] == "0":
		n[i] = "9"
		i -= 1
	n[i] = str(int(n[i]) - 1)
	return n.lstrip("0")


func _blob(nuclei: String) -> void:
	_arms(Vector2.ZERO, Vector2(42, 24), Words.few(state.arms, 40), 18)
	_oval(Vector2.ZERO, Vector2(45, 25), Color("a9d8ce"))
	var k := Words.few(nuclei, 12)
	if k > 12:
		var t := Words.num(nuclei)
		_text(Vector2(0, 1), t, 12 if t.length() > 11 else 17)
		_text(Vector2(0, 15), "nuclei", 15)
		return
	var rows := ceilf(k / 6.0)
	for i in k:
		var row := i / 6
		var here := mini(6, k - row * 6)
		_oval(Vector2((i % 6 - (here - 1) / 2.0) * 12, (row - (rows - 1) / 2) * 14), Vector2(4.5, 4.5), Color("7a3b8f"), 1.5)


# One row per run of equal segments, the head first. At most 4 segments of a run and 6 runs are drawn, with exact counts beside.
func _draw_dragon() -> void:
	var rows: Array = state.segs.slice(0, 6)
	var h := minf(66, 340.0 / rows.size())
	var z := minf(1, h / 62)
	var base := _page()
	_text(Vector2(200, 24), "n = " + Words.num(state.n))
	for j in rows.size():
		var y := 62 + j * h
		if j == 0:
			_shape(PackedVector2Array([Vector2(62, y - 16), Vector2(22, y - 12), Vector2(10, y + 2), Vector2(34, y + 2), Vector2(14, y + 12), Vector2(62, y + 16)]), Color("4f9d69"))
			draw_circle(Vector2(40, y - 7), 3, INK)
		var many := Words.few(rows[j][1], 4)
		var x := 74.0
		for i in 3 if many > 4 else many:
			draw_set_transform_matrix(base * Transform2D(0, Vector2(z, z), 0, Vector2(x, y)))
			_segment(rows[j][0])
			x += 56
		draw_set_transform_matrix(base)
		if many > 4:
			for i: int in [0, 8]:
				draw_line(Vector2(x + i, y - 10), Vector2(x + i + 6, y + 10), INK, 2.5, true)
			_text(Vector2(x + 24, y + 6), Words.num(rows[j][1]) + " in all", 18, false)
	if state.segs.size() > 6:
		_text(Vector2(200, 434), "%s behind these" % Words.count(state.segs.size() - 6, "more group"))


# Spikes on green, a red box with a cross for multiplication, a white bead with a plus for addition.
func _segment(k: int) -> void:
	if k < 0:
		_oval(Vector2(24, 0), Vector2(17, 17), Color("fffdf6"))
		draw_line(Vector2(15, 0), Vector2(33, 0), INK, 4)
		draw_line(Vector2(24, -9), Vector2(24, 9), INK, 4)
	elif k == 0:
		_box(Rect2(0, -16, 48, 32), Color("e0604c"))
		draw_line(Vector2(16, -8), Vector2(32, 8), INK, 4, true)
		draw_line(Vector2(32, -8), Vector2(16, 8), INK, 4, true)
	else:
		draw_line(Vector2(8, 16), Vector2(8, 25), INK, 3)
		draw_line(Vector2(38, 16), Vector2(38, 25), INK, 3)
		_box(Rect2(0, -14, 48, 30), Color("4f9d69"))
		if k > 12:
			_text(Vector2(24, 7), str(k))
			return
		var w := 46.0 / k
		for i in k:
			_shape(PackedVector2Array([Vector2(1 + i * w, -14), Vector2(1 + (i + .5) * w, -29), Vector2(1 + (i + 1) * w, -14)]), Color("e9b44c"), 2)
