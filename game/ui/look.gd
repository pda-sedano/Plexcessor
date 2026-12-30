class_name Look
## Colours, fonts and buttons, shared by every panel.

const INK := Color("1d1a1c")
const PAPER := Color("fbf1da")
const CORAL := Color("e8603f")


static func font(path: String) -> FontVariation:
	var f := FontVariation.new()
	f.base_font = load(path)
	f.fallbacks = [ThemeDB.fallback_font]
	return f


static func box(fill: Color, x := 14, y := 8) -> StyleBoxFlat:
	var b := StyleBoxFlat.new()
	b.bg_color = fill
	b.border_color = INK
	b.set_border_width_all(2)
	b.corner_radius_top_left = 13
	b.corner_radius_top_right = 9
	b.corner_radius_bottom_right = 15
	b.corner_radius_bottom_left = 8
	b.content_margin_left = x
	b.content_margin_right = x
	b.content_margin_top = y
	b.content_margin_bottom = y
	return b


static func theme() -> Theme:
	var t := Theme.new()
	t.default_font = font("res://assets/PatrickHand-Regular.ttf")
	t.default_font_size = 18
	for s: String in ["normal", "hover", "pressed", "disabled", "focus"]:
		var b := box({hover = Color.WHITE, pressed = Color("ffd45e")}.get(s, PAPER))
		if s == "focus":
			b.draw_center = false
			b.set_border_width_all(3)
			b.set_expand_margin_all(3)
		t.set_stylebox(s, "Button", b)
	t.set_stylebox("hover_pressed", "Button", box(Color("ffd45e")))
	for s: String in ["normal", "focus"]:
		var b := box(Color.WHITE, 10)
		b.set_border_width_all(3 if s == "focus" else 2)
		t.set_stylebox(s, "LineEdit", b)
	for c: String in ["font_color", "caret_color"]:
		t.set_color(c, "LineEdit", INK)
	for c: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_hover_pressed_color"]:
		t.set_color(c, "Button", INK)
	t.set_color("font_disabled_color", "Button", Color(INK, .45))
	t.set_color("font_color", "Label", INK)
	t.set_stylebox("panel", "PanelContainer", box(PAPER))
	return t


static func button(text: String, act: Callable, main := false) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size.y = 44
	b.pressed.connect(act)
	if main:
		b.add_theme_stylebox_override("normal", box(CORAL))
	return b


static func label(text := "", px := 18) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", px)
	return l
