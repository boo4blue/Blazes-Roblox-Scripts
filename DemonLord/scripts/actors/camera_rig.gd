## One camera, three views of the same world: first-person, third-person, top-down.
## Changing view only changes presentation and the control frame — never world state.
extends Node3D

const C = preload("res://scripts/core/config.gd")

enum Mode { FIRST, THIRD, TOP }
const MODE_NAMES := ["First person", "Third person", "Top-down"]
const CEILING_LAYER := 1 << 1  # visual layer 2 holds ceilings, hidden from the top-down view

var mode: int = Mode.THIRD
var target: Node3D = null
var yaw := 0.0
var pitch := -0.25
var cam: Camera3D
var _hidden_model_of: Node = null


func _ready() -> void:
	cam = Camera3D.new()
	cam.fov = 70.0
	cam.near = 0.08
	cam.far = 400.0
	add_child(cam)
	cam.current = true


func set_target(t: Node3D, snap_yaw := true) -> void:
	target = t
	if t and snap_yaw:
		yaw = t.rotation.y
	_apply_model_visibility()


func set_mode(m: int) -> void:
	mode = m
	if mode == Mode.FIRST:
		pitch = clampf(pitch, -0.6, 0.6)
	_apply_model_visibility()


func cycle_mode() -> int:
	set_mode((mode + 1) % 3)
	return mode


func look(dx: float, dy: float) -> void:
	yaw -= dx
	if mode != Mode.TOP:
		pitch = clampf(pitch - dy, C.CAM_PITCH_MIN, C.CAM_PITCH_MAX)


## World-space direction for "joystick up", flattened to the ground.
func forward_flat() -> Vector3:
	return Vector3(-sin(yaw), 0, -cos(yaw))


func right_flat() -> Vector3:
	return Vector3(cos(yaw), 0, -sin(yaw))


func _apply_model_visibility() -> void:
	if _hidden_model_of and is_instance_valid(_hidden_model_of):
		_hidden_model_of.set_model_visible(true)
	_hidden_model_of = null
	if target and mode == Mode.FIRST and target.has_method("set_model_visible"):
		target.set_model_visible(false)
		_hidden_model_of = target
	cam.cull_mask = 0xFFFFF & ~CEILING_LAYER if mode == Mode.TOP else 0xFFFFF


func _process(_delta: float) -> void:
	if target == null or not is_instance_valid(target):
		return
	var p := target.global_position
	var h := 1.0
	if "kind" in target:
		h = 1.12 if target.kind == "demon_lord" else (0.72 if target.kind == "goblin" else 1.0)
	match mode:
		Mode.FIRST:
			if target.dead:
				_place_third(p, h)
				return
			var head := p + Vector3(0, C.CAM_FP_HEIGHT * h, 0) + forward_flat() * 0.12
			cam.global_position = head
			cam.global_rotation = Vector3(pitch, yaw, 0)
			target.rotation.y = yaw  # body turns with the view in first person
		Mode.THIRD:
			_place_third(p, h)
		Mode.TOP:
			var back := -forward_flat() * C.CAM_TOP_BACK
			cam.global_position = p + Vector3(0, C.CAM_TOP_HEIGHT, 0) + back
			cam.look_at(p + Vector3(0, 0.8, 0), Vector3.UP)


func _place_third(p: Vector3, h: float) -> void:
	var pivot := p + Vector3(0, C.CAM_TP_HEIGHT * h, 0)
	var dir := Basis.from_euler(Vector3(pitch, yaw, 0)) * Vector3(0, 0, 1)
	var want := pivot + dir * C.CAM_TP_DISTANCE * h
	var space := get_world_3d().direct_space_state
	var q := PhysicsRayQueryParameters3D.create(pivot, want, 1)
	var hit := space.intersect_ray(q)
	if hit:
		want = hit.position - dir * 0.25
	cam.global_position = want
	cam.look_at(pivot, Vector3.UP)
