## The Adventurer Observation Chamber's scrying orb: opens the observation panel.
extends Node3D

signal opened

var orb: Node3D
var _t := 0.0


func build(model: PackedScene) -> void:
	add_to_group("interactable")
	var m := model.instantiate()
	add_child(m)
	orb = m.find_child("Orb", true, false)
	var light := OmniLight3D.new()
	light.light_color = Color(0.6, 0.25, 1.0)
	light.light_energy = 2.2
	light.omni_range = 7.0
	light.position = Vector3(0, 2.3, 0)
	add_child(light)
	var col := StaticBody3D.new()
	var sh := CollisionShape3D.new()
	var cyl := CylinderShape3D.new()
	cyl.radius = 0.8
	cyl.height = 1.6
	sh.shape = cyl
	sh.position.y = 0.8
	col.add_child(sh)
	add_child(col)
	var label := Label3D.new()
	label.text = "Observation Chamber"
	label.font_size = 48
	label.outline_size = 12
	label.modulate = Color(0.85, 0.7, 1.0)
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.position = Vector3(0, 3.3, 0)
	add_child(label)


func _process(delta: float) -> void:
	_t += delta
	if orb:
		orb.position.y = sin(_t * 1.6) * 0.12
		orb.rotation.y += delta * 0.8


func interact_point() -> Vector3:
	return global_position + Vector3(0, 1.0, 0)


func get_prompt(by) -> String:
	return "Observe Adventurers" if by and by.kind == "demon_lord" else ""


func interact(_by) -> void:
	opened.emit()
