## A dimensional gate between the castle and a world region.
extends Node3D

signal travel(by)

var destination_label := ""


func build(model: PackedScene, p_label: String) -> void:
	destination_label = p_label
	add_to_group("interactable")
	var m := model.instantiate()
	add_child(m)
	var surf := m.find_child("PortalSurface", true, false) as MeshInstance3D
	if surf:
		var sm := ShaderMaterial.new()
		sm.shader = preload("res://shaders/portal.gdshader")
		surf.material_override = sm
	var light := OmniLight3D.new()
	light.light_color = Color(0.65, 0.3, 1.0)
	light.light_energy = 2.5
	light.omni_range = 9.0
	light.position = Vector3(0, 2.0, 1.0)
	add_child(light)
	for side in [-1, 1]:
		var sb := StaticBody3D.new()
		var cs := CollisionShape3D.new()
		var bx := BoxShape3D.new()
		bx.size = Vector3(1.0, 5.0, 1.2)
		cs.shape = bx
		cs.position = Vector3(side * 2.2, 2.5, 0)
		sb.add_child(cs)
		add_child(sb)


func interact_point() -> Vector3:
	return global_position + Vector3(0, 1.0, 0.8)


func get_prompt(by) -> String:
	return ("Travel: " + destination_label) if by and by.kind == "demon_lord" else ""


func interact(by) -> void:
	travel.emit(by)
