## Helpers shared by the castle and region levels.
extends RefCounted

const C = preload("res://scripts/core/config.gd")
const ActorScript = preload("res://scripts/actors/actor.gd")

const MODELS := {
	"demon_lord": preload("res://art/models/demon_lord.glb"),
	"adventurer": preload("res://art/models/adventurer.glb"),
	"goblin": preload("res://art/models/goblin.glb"),
}


static func v3(a) -> Vector3:
	return Vector3(a[0], a[1], a[2]) if a is Array and a.size() == 3 else Vector3.ZERO


## Static trimesh collision for every mesh under `root` (level geometry).
static func add_collision(root: Node) -> void:
	for mi in root.find_children("*", "MeshInstance3D", true, false):
		mi.create_trimesh_collision()
		for ch in mi.get_children():
			if ch is StaticBody3D:
				ch.collision_layer = 1
				ch.collision_mask = 0


static func set_layers(root: Node, layers: int) -> void:
	for vi in root.find_children("*", "VisualInstance3D", true, false):
		vi.layers = layers


static func set_shadows(root: Node, on: bool) -> void:
	for gi in root.find_children("*", "GeometryInstance3D", true, false):
		gi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if on else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


static func make_actor(kind: String, display_name: String):
	var a = ActorScript.new()
	a.setup(kind, MODELS[kind])
	a.display_name = display_name
	return a


static func make_demon_lord():
	var a = make_actor("demon_lord", "The Demon Lord")
	a.entity_id = "demon_lord"
	a.invulnerable = true
	a.max_hp = 999
	a.hp = 999
	a.damage = C.DEMON_LORD_DAMAGE
	return a


static func apply_adventurer_stats(a, rec: Dictionary) -> void:
	a.max_hp = int(rec.max_hp)
	a.hp = int(rec.hp)
	a.damage = C.ADVENTURER_BASE_DAMAGE + C.ADVENTURER_DAMAGE_PER_LEVEL * int(rec.level)


static func make_adventurer(rec: Dictionary):
	var a = make_actor("adventurer", rec.name)
	a.entity_id = rec.id
	apply_adventurer_stats(a, rec)
	var t: Array = rec.get("tunic", [])
	if t.size() == 3:
		a.tint_material("AV_Tunic", Color(t[0], t[1], t[2]))
	var h: Array = rec.get("hair", [])
	if h.size() == 3:
		a.tint_material("AV_Hair", Color(h[0], h[1], h[2]))
	return a


static func make_label(text: String, color: Color, height: float) -> Label3D:
	var l := Label3D.new()
	l.text = text
	l.font_size = 40
	l.outline_size = 10
	l.modulate = color
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.no_depth_test = false
	l.position.y = height
	l.pixel_size = 0.006
	return l


static func flicker_light(pos: Vector3, color: Color, energy: float, rng: float) -> OmniLight3D:
	var l := OmniLight3D.new()
	l.position = pos
	l.light_color = color
	l.light_energy = energy
	l.omni_range = rng
	l.omni_attenuation = 1.2
	l.set_meta("base_energy", energy)
	l.add_to_group("flicker")
	return l
