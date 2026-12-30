extends Node
## The walkable world: level, Climber, zoom and buttons. The rules are in rust/logic, and none of them know this file exists.

const START := "(b0 r(0) 0)"
const STEPS := 9
const VIEW := 1080.0                # world units from top to bottom, 96 to a tile
@onready var level: Node2D = $World/Level
var player := Player.new()
var climber := ClimberLook.new()
var view := TreeView.new()
var root := 0
var stem := 60.0
var _hills: Array[Sprite2D] = []
var _signs: Array[Label] = []
var _sky := ColorRect.new()
var _paper := ColorRect.new()
var _front_tiles: CanvasLayer
var _centre := Vector2.ZERO
var _zoom := 1.0
var _home: Array[float] = []        # where the root stood when the zoom began, and the camera
var _home_centre := Vector2.ZERO
var _pend := 0.0
var _at := Vector2.ZERO
var _clock := 0.0
var _touches := {}
var _frames := 0
var _said := Look.label()
var _dive: Button
var _look: Button
var _fight: FightScreen
var _pad: Control
var _hold := {left = false, right = false}


func _ready() -> void:
	get_window().content_scale_factor = DisplayServer.screen_get_scale()
	_grow_tree()
	_build_world()
	_build_hud()
	get_window().focus_exited.connect(func() -> void: _hold = {left = false, right = false})
	_jump_to_player()


func _grow_tree() -> void:
	var plex := Plex.new()
	root = plex.parse(START)
	for c in range(1, STEPS + 1):
		root = plex.step(root, c)
	view.core.callv("setup", plex.tables())
	view.core.set_root(root)
	var b := Array(view.core.box_of(root))
	stem = minf(330 / -b[2], 420 / (b[1] - b[0]))


# ---- the world, back to front: sky, hills, paper, level, tree, then the pot and the grass in front of it

func _layer(n: int, moves: bool) -> CanvasLayer:
	var l := CanvasLayer.new()
	l.layer = n
	l.follow_viewport_enabled = moves
	add_child(l)
	return l


func _build_world() -> void:
	var small := SubViewport.new()
	small.size = Vector2i(480, 270)
	small.disable_3d = true
	small.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	add_child(small)
	_sky.size = Vector2(480, 270)
	_sky.material = ShaderMaterial.new()
	_sky.material.shader = preload("res://main/sky.gdshader")
	small.add_child(_sky)
	var picture := TextureRect.new()
	picture.texture = small.get_texture()
	picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	picture.set_anchors_preset(Control.PRESET_FULL_RECT)
	picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer(-10, false).add_child(picture)
	var far := _layer(-9, true)
	for i in 3:
		var h := Sprite2D.new()
		h.texture = load("res://assets/hill%d.png" % i)
		h.centered = false
		h.region_enabled = true
		h.region_rect = Rect2(0, 3, 9000, 1094)          # not to the very edge, or the bottom row bleeds into the top
		h.texture_repeat = CanvasItem.TEXTURE_REPEAT_ENABLED
		h.position = Vector2(-3000, 1347 - [620, 480, 340][i] - 220)
		far.add_child(h)
		_hills.append(h)
	_paper.color = Color("f7e3c3")
	_paper.set_anchors_preset(Control.PRESET_FULL_RECT)
	_paper.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer(-5, false).add_child(_paper)
	for m in level.get_children():
		if m.has_meta("text"):
			var s := Look.label(m.get_meta("text"), 34)
			s.theme = Look.theme()
			s.add_theme_stylebox_override("normal", Look.box(Look.PAPER, 18, 10))
			s.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			s.modulate.a = 0
			level.add_child(s)
			s.position = m.position - Vector2(s.get_minimum_size().x / 2, 118 + s.get_minimum_size().y)
			s.set_meta("x", m.position.x)
			_signs.append(s)
	$World.add_child(player)
	player.place(level.get_node("Start").position)
	_layer(1, false).add_child(view)
	_front_tiles = _layer(2, true)
	_front_tiles.add_child(climber)
	level.get_node("Front").reparent(_front_tiles)


func _size() -> Vector2:
	return get_viewport().get_visible_rect().size


func _follow_to() -> Vector2:
	var half := _size() / 2 / _zoom
	var to := player.smooth() - Vector2(0, 190)
	return Vector2(clampf(to.x, half.x, maxf(half.x, 5760 - half.x)), clampf(to.y, -1400 + half.y, maxf(-1400 + half.y, 1632 - half.y)))


func _jump_to_player() -> void:
	_zoom = minf(_size().y / VIEW, _size().x / 900)
	_centre = _follow_to()


func _aim_camera() -> void:
	get_viewport().canvas_transform = Transform2D(0, Vector2.ONE * _zoom, 0, _size() / 2 - _centre * _zoom)


# Where the level holds the root of the tree on screen: x, y, angle, size
func _anchor() -> Array[float]:
	var at := get_viewport().canvas_transform * (climber.transform * ClimberLook.TREE_AT)
	return [at.x, at.y, climber.rotation, stem * _zoom]


func can_zoom() -> bool:
	return player.is_on_floor() and _frames > 2 and not _fight.visible


func begin_zoom() -> void:
	_home = _anchor()
	_home_centre = _centre
	player.can_move = false
	_pend = 0
	view.core.begin()


func _process(dt: float) -> void:
	_clock += dt
	dt = minf(dt, .05)
	var core := view.core
	var d := DisplayServer.screen_get_scale()
	core.resize(_size().x, _size().y, d)
	var on: bool = core.is_on()
	if not on:
		player.can_move = not _fight.visible
		player.walk = Input.get_axis("left", "right") + float(_hold.right) - float(_hold.left)
		player.jump_held = Input.is_action_pressed("jump") or _hold.get("jump", false)
		climber.follow(player, dt)
		_zoom = minf(_size().y / VIEW, _size().x / 900)
		_centre = _centre.lerp(_follow_to(), 1 - pow(.88, dt * 60))
		_aim_camera()
		_fade(0)
		for s in _signs:
			s.modulate.a = lerpf(s.modulate.a, 1.0 if absf(player.position.x - s.get_meta("x")) < 170 else 0.0, 1 - exp(-dt * 10))
		core.callv("tick", [dt] + _anchor())
	else:
		climber.follow(player, dt)
		if absf(_pend) > 1e-4:
			var k := _pend * (1 - exp(-dt * 16))
			_pend -= k
			if not core.returning():
				core.zoom(exp(k), _at.x, _at.y)
		if core.callv("tick", [dt] + _home):
			core.leave_zoom()
			core.set_root(root)
			_centre = _home_centre
			_zoom = minf(_size().y / VIEW, _size().x / 900)
			_aim_camera()
			_fade(0)
			core.callv("tick", [0.0] + _anchor())
		else:
			_fade(core.mag())
			var r := Array(core.surface())
			if r:                            # hold the world so that the pot stays under the tree
				var z: float = minf(_size().y / VIEW, _size().x / 900) * r[3] / _home[3]
				_zoom = z
				_centre = climber.transform * ClimberLook.TREE_AT - (Vector2(r[0], r[1]) - _size() / 2) / z
				_aim_camera()
	_sky.material.set_shader_parameter("t", _clock)
	_sky.material.set_shader_parameter("aspect", _size().x / _size().y)
	_sky.material.set_shader_parameter("pan", (_centre.x - 960) * .00006 if not on else _sky.material.get_shader_parameter("pan"))
	for i in 3:
		_hills[i].position.x = -3000 + (_centre.x - 960) * (1 - [.08, .18, .34][i])
	view.redraw(dt, _size(), d)
	_frames += 1
	if _frames % 6 == 0:
		_words()


# How much of the world still shows, from how far in we are (in powers of ten).
func _fade(m: float) -> void:
	var a := clampf((1.35 - m) / .75, 0, 1)
	for h in _hills:
		h.modulate.a = a
		h.visible = a > 0
	level.modulate.a = a
	level.visible = a > 0
	for c: CanvasItem in _front_tiles.get_children():
		c.modulate.a = a
		c.visible = a > 0
	_paper.color.a = (1 - a) * .62


# ---- keys, wheel, dragging and pinching

func nudge(amount: float, at: Vector2) -> void:
	var core := view.core
	if not core.is_on():
		if amount < 0 or not can_zoom():
			return
		begin_zoom()
	if core.is_diving() or core.returning():
		core.stop()
	_pend = clampf(_pend + amount, -3, 3)
	_at = at


func _unhandled_input(e: InputEvent) -> void:
	if _fight.visible:
		return
	var core := view.core
	if e is InputEventKey and e.pressed:
		if e.keycode in [KEY_EQUAL, KEY_PLUS, KEY_KP_ADD]:
			nudge(.4, _size() / 2)
		elif e.keycode in [KEY_MINUS, KEY_KP_SUBTRACT]:
			nudge(-.4, _size() / 2)
		elif not e.echo:
			if core.is_on() and not core.returning() and (e.keycode in [KEY_ESCAPE, KEY_HOME] or e.is_action("left") or e.is_action("right") or e.is_action("jump")):
				core.go_home()
			elif e.is_action("jump"):
				player.jump()
	elif e is InputEventMouseButton and e.pressed and e.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN]:
		# a browser reports 0.03 for each pixel scrolled, a desktop 1 for each notch
		var f: float = e.factor if e.factor else 1.0
		var a := minf(.42, f * (.1167 if OS.has_feature("web") else .35))
		nudge(a if e.button_index == MOUSE_BUTTON_WHEEL_UP else -a, e.position)
	elif e is InputEventMagnifyGesture:
		nudge(log(e.factor), e.position)
	elif e is InputEventScreenTouch:
		if e.pressed:
			_touches[e.index] = e.position
		else:
			_touches.erase(e.index)
	elif e is InputEventScreenDrag:
		if _touches.size() == 2:
			var o: Vector2 = _touches.values()[0 if _touches.keys()[1] == e.index else 1]
			nudge(log(e.position.distance_to(o) / maxf(1, _touches[e.index].distance_to(o))), (e.position + o) / 2)
		_touches[e.index] = e.position
	if e is InputEventMouseMotion and e.button_mask & MOUSE_BUTTON_MASK_LEFT and core.is_on() and _touches.size() < 2:
		if core.is_diving() or core.returning():
			core.stop()
		core.pan(e.relative.x, e.relative.y)


# ---- words and buttons

func _words() -> void:
	var core := view.core
	var m: float = core.mag()
	if not core.is_on():
		_said.text = "Walk with the buttons. Stop, then pinch to zoom into your tree." if _pad.visible or DisplayServer.is_touchscreen_available() else "Walk with the arrow keys, jump with Space. Stop, then scroll to zoom into your tree."
	else:
		var far := power(m) if m >= 4 else "%.1f" % pow(10, m) if m < 1 else "%.0f" % pow(10, m)
		_said.text = ("The tree ends here, %s times closer than you started." if core.has_ended() else "Zoomed in %s times.") % far
	_dive.text = "Dive into the tree" if not core.is_on() else "Flying back…" if core.returning() else "Fly back"
	_pad.visible = DisplayServer.is_touchscreen_available() and not core.is_on() and not _fight.visible

static func power(l: float) -> String:
	var e := floori(l + 1e-9)
	return "%.1f × 10%s" % [pow(10, l - e), Words.sup(e)]


func _swap_look() -> void:
	view.realistic = not view.realistic
	_look.text = "Ink tree" if view.realistic else "Realistic tree"


func _press_dive() -> void:
	if view.core.is_on():
		view.core.go_home()
	elif can_zoom():
		begin_zoom()
		view.core.dive()


func _build_hud() -> void:
	var hud := Control.new()
	hud.theme = Look.theme()
	hud.set_anchors_preset(Control.PRESET_FULL_RECT)
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_layer(10, false).add_child(hud)
	var foot := VBoxContainer.new()
	foot.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_WIDE, Control.PRESET_MODE_MINSIZE, 12)
	foot.grow_vertical = Control.GROW_DIRECTION_BEGIN
	foot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	hud.add_child(foot)
	_pad = HBoxContainer.new()
	_pad.hide()
	_pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for k: Array in [["left", "Left"], ["right", "Right"], ["", ""], ["jump", "Jump"]]:
		if not k[0]:
			var gap := Control.new()
			gap.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			gap.mouse_filter = Control.MOUSE_FILTER_IGNORE
			_pad.add_child(gap)
			continue
		var b := Look.button(k[1], func() -> void: pass)
		b.custom_minimum_size = Vector2(64, 64)
		b.focus_mode = Control.FOCUS_NONE
		b.button_down.connect(func() -> void: _hold[k[0]] = true; if k[0] == "jump": player.jump())
		b.button_up.connect(func() -> void: _hold[k[0]] = false)
		_pad.add_child(b)
	foot.add_child(_pad)
	_said.add_theme_stylebox_override("normal", Look.box(Look.PAPER, 12, 6))
	_said.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	foot.add_child(_said)
	var buttons := HFlowContainer.new()
	buttons.alignment = FlowContainer.ALIGNMENT_CENTER
	buttons.mouse_filter = Control.MOUSE_FILTER_IGNORE
	foot.add_child(buttons)
	_dive = Look.button("Dive into the tree", _press_dive, true)
	_look = Look.button("Realistic tree", _swap_look)
	for b: Button in [_dive, _look, Look.button("Try a fight", func() -> void: _fight.show())]:
		b.focus_mode = Control.FOCUS_NONE         # so that Space jumps instead of pressing the last button
		buttons.add_child(b)
	_fight = FightScreen.new()
	hud.add_child(_fight)
	_fight.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 10)
	_fight.hide()
	_fight.closed.connect(_fight.hide)
