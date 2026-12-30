class_name TreeView
extends MultiMeshInstance2D
## Draws the branches that ZoomCore (rust/logic/src/zoom.rs) says are on screen. It decides nothing itself.

const INK := preload("res://tree/ink.gdshader")
const REAL := preload("res://tree/real.gdshader")
var core := ZoomCore.new()
var realistic := false: set = _set_realistic
var _ink := ShaderMaterial.new()
var _real := ShaderMaterial.new()
var _room := 0
var _boil := 0.0


func _ready() -> void:
	_ink.shader = INK
	_real.shader = REAL
	_real.set_shader_parameter("bark_map", preload("res://assets/bark.png"))
	var square := ArrayMesh.new()
	var parts := []
	parts.resize(Mesh.ARRAY_MAX)
	parts[Mesh.ARRAY_VERTEX] = PackedVector2Array([Vector2(0, 0), Vector2(1, 0), Vector2(0, 1), Vector2(1, 1)])
	square.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLE_STRIP, parts, [], {}, Mesh.ARRAY_FLAG_USE_2D_VERTICES)
	multimesh = MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_2D
	multimesh.use_custom_data = true
	multimesh.mesh = square
	multimesh.custom_aabb = AABB(Vector3(-1e5, -1e5, -1), Vector3(2e5, 2e5, 2))
	_set_realistic(false)


func _set_realistic(yes: bool) -> void:
	realistic = yes
	material = _real if yes else _ink


## Call once a frame, after the core has moved.
func redraw(dt: float, size: Vector2, dpr: float) -> void:
	_boil += dt
	var drawn := core.fill()
	while _room < drawn:
		_room = maxi(1024, _room * 2)
		multimesh.instance_count = _room
	if _room > 4096 and drawn < _room / 5:
		_room /= 2
		multimesh.instance_count = _room
	RenderingServer.multimesh_set_buffer(multimesh.get_rid(), core.pieces(_room))
	multimesh.visible_instance_count = drawn
	var m: ShaderMaterial = material
	m.set_shader_parameter("res", size * dpr)
	m.set_shader_parameter("dpr", dpr)
	if not realistic:
		m.set_shader_parameter("boil", floorf(_boil * 5) as int % 3 * 2.1)
