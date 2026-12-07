## The Demon Lord's castle: great hall, throne, observation orb, door, portal antechamber.
extends Node3D

const C = preload("res://scripts/core/config.gd")
const T = preload("res://scripts/world/level_tools.gd")
const DoorScript = preload("res://scripts/world/door.gd")
const OrbScript = preload("res://scripts/world/observation_orb.gd")
const PortalScript = preload("res://scripts/world/portal.gd")

signal travel_requested(by)
signal observe_requested

const SCENE_NAME := "castle"
var layout: Dictionary
var bodies: Dictionary = {}  # id -> Actor
var door
var _t := 0.0


func build() -> void:
	layout = Game.castle_layout
	_environment()
	var hall: Node3D = load("res://art/models/castle_hall.glb").instantiate()
	add_child(hall)
	T.add_collision(hall)
	var ceil: Node3D = load("res://art/models/castle_ceiling.glb").instantiate()
	add_child(ceil)
	T.set_layers(ceil, 2)
	T.add_collision(ceil)
	# lights: alternate torches + braziers (Compatibility renderer has a per-object light budget)
	var torches: Array = layout.torches
	for i in torches.size():
		if i % 2 == 0:
			add_child(T.flicker_light(T.v3(torches[i]), Color(1.0, 0.62, 0.3), 2.4, 11.0))
	for b in layout.braziers:
		add_child(T.flicker_light(T.v3(b), Color(1.0, 0.5, 0.2), 3.0, 10.0))
	var throne_light := OmniLight3D.new()
	throne_light.position = T.v3(layout.throne_seat) + Vector3(0, 4, -2)
	throne_light.light_color = Color(0.8, 0.2, 0.3)
	throne_light.light_energy = 1.5
	throne_light.omni_range = 9
	add_child(throne_light)

	door = DoorScript.new()
	add_child(door)
	door.position = T.v3(layout.door_hinge)
	door.build(load("res://art/models/castle_door.glb"), "castle_main")

	var orb = OrbScript.new()
	add_child(orb)
	orb.position = T.v3(layout.orb)
	orb.build(load("res://art/models/obs_orb.glb"))
	orb.opened.connect(func(): observe_requested.emit())

	var portal = PortalScript.new()
	add_child(portal)
	portal.position = T.v3(layout.portal)
	portal.build(load("res://art/models/portal.glb"), "Emberfold Vale")
	portal.travel.connect(func(by): travel_requested.emit(by))
	add_child(_sign("Gate to Emberfold Vale", T.v3(layout.portal) + Vector3(0, 5.6, 0)))

	_spawn_demon_lord()


func _sign(text: String, pos: Vector3) -> Label3D:
	var l := T.make_label(text, Color(0.9, 0.75, 1.0), 0)
	l.position = pos
	l.pixel_size = 0.01
	return l


func _environment() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.02, 0.015, 0.03)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.35, 0.3, 0.45)
	env.ambient_light_energy = 0.55
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	env.glow_intensity = 0.6
	env.glow_bloom = 0.1
	env.fog_enabled = true
	env.fog_light_color = Color(0.12, 0.08, 0.14)
	env.fog_density = 0.012
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var moon := DirectionalLight3D.new()
	moon.light_color = Color(0.45, 0.5, 0.9)
	moon.light_energy = 0.35
	moon.rotation_degrees = Vector3(-55, 30, 0)
	add_child(moon)


func _spawn_demon_lord() -> void:
	var rec: Dictionary = Game.state.get_entity("demon_lord")
	if rec.scene != SCENE_NAME:
		return
	var dl = T.make_demon_lord()
	add_child(dl)
	if rec.pos.is_empty():
		dl.global_position = T.v3(layout.spawn)
		dl.rotation.y = 0.0
	else:
		dl.global_position = T.v3(rec.pos) + Vector3(0, 0.05, 0)
		dl.rotation.y = float(rec.yaw)
	bodies["demon_lord"] = dl
	Game.register_body("demon_lord", dl)


func arrival_point() -> Vector3:
	return T.v3(layout.portal_arrive)


func sync_records() -> void:
	for id in bodies:
		var b = bodies[id]
		if not is_instance_valid(b):
			continue
		var rec: Dictionary = Game.state.get_entity(id)
		if rec.is_empty() or rec.scene != SCENE_NAME:
			continue
		rec.pos = [snappedf(b.global_position.x, 0.01), snappedf(b.global_position.y, 0.01), snappedf(b.global_position.z, 0.01)]
		rec.yaw = b.rotation.y


func _physics_process(_delta: float) -> void:
	sync_records()


func _process(delta: float) -> void:
	_t += delta
	for l in get_tree().get_nodes_in_group("flicker"):
		if is_ancestor_of(l):
			l.light_energy = l.get_meta("base_energy") * (0.85 + 0.15 * sin(_t * 9.0 + l.position.x * 3.0) * sin(_t * 5.3 + l.position.z))


func teardown() -> void:
	sync_records()
	for id in bodies:
		Game.unregister_body(id)
	bodies.clear()
