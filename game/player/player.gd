class_name Player
extends CharacterBody2D
## How the Climber moves. Knows nothing about how it looks: climber_look.gd reads these variables.

const SPEED := 540.0
const GRAVITY := 3600.0
var facing := 1
var can_move := true
var walk := 0.0                 # -1 left, 1 right
var jump_held := false
var _jump_at := -1.0
var _ground_at := -1.0
var _clock := 0.0
var _safe := Vector2.ZERO
var _was := Vector2.ZERO


func _init() -> void:
	var box := RectangleShape2D.new()
	box.size = Vector2(84, 132)
	var shape := CollisionShape2D.new()
	shape.shape = box
	shape.position = Vector2(0, -66)
	add_child(shape)
	floor_snap_length = 8


func place(at: Vector2) -> void:
	position = at
	velocity = Vector2.ZERO
	_was = at
	_safe = at


func jump() -> void:
	_jump_at = _clock


## The position between two physics steps, so that movement is smooth on any screen.
func smooth() -> Vector2:
	return _was.lerp(position, Engine.get_physics_interpolation_fraction())


func _physics_process(dt: float) -> void:
	_was = position
	_clock += dt
	var on := is_on_floor()
	if on:
		_ground_at = _clock
	var want := walk if can_move else 0.0
	velocity.x = lerpf(velocity.x, want * SPEED, 1 - exp(-dt * (14 if on else 8)))
	if want:
		facing = 1 if want > 0 else -1
	elif absf(velocity.x) < 8:
		velocity.x = 0
	velocity.y = minf(velocity.y + GRAVITY * dt, 1700)
	if can_move and _clock - _jump_at < .12 and _clock - _ground_at < .1:
		velocity.y = -1420
		_jump_at = -1
		_ground_at = -1
	if not jump_held and velocity.y < -500:
		velocity.y *= exp(-dt * 9)
	move_and_slide()
	if is_on_floor() and _was.distance_to(position) < 30 and test_move(transform.translated(Vector2(-facing * 90, 0)), Vector2(0, 20)):
		_safe = position + Vector2(-facing * 90, 0)
	if position.y > 1900:         # fell in: back to the edge
		place(_safe)
