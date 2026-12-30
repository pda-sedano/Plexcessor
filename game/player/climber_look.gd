class_name ClimberLook
extends Node2D
## Draws the Climber from the Player's state. Each piece has three slightly different drawings, so the lines "boil".

const POT := 1.9
const TREE_AT := Vector2(0, -66 * POT)
const PIECES := {foot = [Vector2(-8, -6), ""], pot = [Vector2(-40, -76), ""], face = [Vector2(-24, -52), ""]}
var _pics := {}
var _feet: Array[Sprite2D] = []
var _all: Array[Sprite2D] = []
var _face: Sprite2D
var _step := 0.0
var _boil := 0.0


func _ready() -> void:
	for k: String in PIECES:
		_pics[k] = [load("res://assets/%s0.png" % k), load("res://assets/%s1.png" % k), load("res://assets/%s2.png" % k)]
	_feet = [_piece("foot"), _piece("foot")]
	_piece("pot")
	_face = _piece("face")


func _piece(k: String) -> Sprite2D:
	var s := Sprite2D.new()
	s.texture = _pics[k][0]
	s.centered = false
	s.offset = PIECES[k][0] * 6
	s.scale = Vector2.ONE * POT / 6
	s.set_meta("k", k)
	add_child(s)
	_all.append(s)
	return s


func follow(p: Player, dt: float) -> void:
	position = p.smooth()
	var go := absf(p.velocity.x) / Player.SPEED if p.can_move else 0.0
	_step += dt * go * 15
	rotation = lerpf(rotation, p.velocity.x / Player.SPEED * .07, 1 - exp(-dt * 10))
	for i in 2:
		var a := _step + i * PI
		_feet[i].position = Vector2((10 if i else -10) * POT + sin(a) * 9 * go * p.facing, (-14 - (maxf(0, cos(a)) * 6 * go if p.is_on_floor() else 5.0)) * POT)
		_feet[i].scale.x = p.facing * POT / 6
	_face.position.x = p.facing * 4 * go
	_boil += dt
	for s in _all:
		s.texture = _pics[s.get_meta("k")][int(_boil / .17) % 3]
