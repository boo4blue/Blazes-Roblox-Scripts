## Turns touch (and keyboard/mouse on desktop) input into commands for whichever body the player
## currently controls. Finds the nearest interactable for the context button.
extends Node

const C = preload("res://scripts/core/config.gd")

signal interact_target_changed(node, prompt: String)

var actor = null  # controlled Actor
var rig  # CameraRig
var touch  # TouchControls
var enabled := true
var _focus = null
var _focus_prompt := ""
var _mouse_look := false


func set_actor(a) -> void:
	if actor and is_instance_valid(actor):
		actor.player_controlled = false
		actor.set_move(Vector3.ZERO, false)
	actor = a
	if actor:
		actor.player_controlled = true


func _unhandled_input(event: InputEvent) -> void:
	if not enabled:
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_RIGHT:
		_mouse_look = event.pressed
	elif event is InputEventMouseMotion and _mouse_look:
		rig.look(event.relative.x * C.CAM_LOOK_SENS_MOUSE, event.relative.y * C.CAM_LOOK_SENS_MOUSE)
	elif event is InputEventKey and event.pressed and not event.echo:
		match event.keycode:
			KEY_SPACE:
				_do("jump")
			KEY_F:
				_do("attack")
			KEY_E:
				_do("interact")


func _do(action: String) -> void:
	if actor == null or actor.dead:
		return
	match action:
		"jump":
			actor.jump()
		"attack":
			actor.attack()
		"interact":
			if _focus and is_instance_valid(_focus):
				_focus.interact(actor)


func _physics_process(_delta: float) -> void:
	if actor == null or not is_instance_valid(actor) or not enabled:
		return
	var v := Vector2.ZERO
	if touch:
		v = touch.move_vector()
	var kb := Vector2(
		float(Input.is_physical_key_pressed(KEY_D)) - float(Input.is_physical_key_pressed(KEY_A)),
		float(Input.is_physical_key_pressed(KEY_S)) - float(Input.is_physical_key_pressed(KEY_W)))
	if kb.length() > 0.0:
		v = kb.normalized()
	var run := v.length() > C.RUN_STICK_THRESHOLD or Input.is_physical_key_pressed(KEY_SHIFT)
	var dir: Vector3 = rig.right_flat() * v.x - rig.forward_flat() * v.y
	actor.set_move(dir, run)
	if touch:
		var look: Vector2 = touch.consume_look()
		rig.look(look.x * C.CAM_LOOK_SENS_TOUCH, look.y * C.CAM_LOOK_SENS_TOUCH)
	_update_focus()


func _update_focus() -> void:
	var best = null
	var best_d := C.INTERACT_RANGE
	var prompt := ""
	for n in get_tree().get_nodes_in_group("interactable"):
		if n == actor or not is_instance_valid(n):
			continue
		var p: Vector3 = n.interact_point() if n.has_method("interact_point") else n.global_position
		var d := p.distance_to(actor.global_position)
		if d < best_d:
			var pr: String = n.get_prompt(actor)
			if pr != "":
				best_d = d
				best = n
				prompt = pr
	if best != _focus or prompt != _focus_prompt:
		_focus = best
		_focus_prompt = prompt
		interact_target_changed.emit(best, prompt)
