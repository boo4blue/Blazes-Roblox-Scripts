## A persistent door. Its open state lives in WorldState, so it is the same in every camera view
## and after save/load.
extends Node3D

const OPEN_ANGLE := -100.0

var door_id := "castle_main"
var pivot: Node3D
var body: AnimatableBody3D
var _open := false
var _tween: Tween


func build(model: PackedScene, p_id: String) -> void:
	door_id = p_id
	add_to_group("interactable")
	pivot = Node3D.new()
	add_child(pivot)
	pivot.add_child(model.instantiate())
	body = AnimatableBody3D.new()
	var col := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(3.0, 4.0, 0.25)
	col.shape = box
	col.position = Vector3(1.5, 2.0, 0)
	body.add_child(col)
	pivot.add_child(body)
	_open = bool(Game.state.doors.get(door_id, false))
	pivot.rotation_degrees.y = OPEN_ANGLE if _open else 0.0


func is_open() -> bool:
	return _open


func interact_point() -> Vector3:
	return global_position + Vector3(1.5, 1.0, 0)


func get_prompt(by) -> String:
	if by == null or by.kind != "demon_lord":
		return ""
	return "Close Door" if _open else "Open Door"


func interact(_by) -> void:
	set_open(not _open)


func set_open(v: bool) -> void:
	_open = v
	Game.set_door(door_id, v)
	if _tween:
		_tween.kill()
	_tween = create_tween()
	_tween.tween_property(pivot, "rotation_degrees:y", OPEN_ANGLE if v else 0.0, 0.8).set_trans(Tween.TRANS_SINE)
