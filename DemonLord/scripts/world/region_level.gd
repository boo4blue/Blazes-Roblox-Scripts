## Emberfold Vale: the first world region. Village, forest, goblin camp, portal home.
## Adventurers here are live bodies built from their persistent records.
extends Node3D

const C = preload("res://scripts/core/config.gd")
const T = preload("res://scripts/world/level_tools.gd")
const Sim = preload("res://scripts/core/world_sim.gd")
const PortalScript = preload("res://scripts/world/portal.gd")
const AdvAI = preload("res://scripts/actors/adventurer_ai.gd")
const GobAI = preload("res://scripts/actors/goblin_ai.gd")

signal travel_requested(by)
signal possess_requested(id)

const SCENE_NAME := "world"
var layout: Dictionary
var bodies: Dictionary = {}  # persistent id -> Actor
var goblins: Array = []
var _t := 0.0


func build() -> void:
	layout = Game.world_layout
	_environment()
	var terrain: Node3D = load("res://art/models/world_terrain.glb").instantiate()
	add_child(terrain)
	T.add_collision(terrain)
	T.set_shadows(terrain, false)
	var props: Node3D = load("res://art/models/world_props.glb").instantiate()
	add_child(props)
	T.add_collision(props)
	var portal = PortalScript.new()
	add_child(portal)
	portal.position = T.v3(layout.portal)
	portal.build(load("res://art/models/portal.glb"), "The Demon Lord's Castle")
	portal.travel.connect(func(by): travel_requested.emit(by))
	add_child(T.flicker_light(T.v3(layout.campfire_light), Color(1.0, 0.55, 0.2), 3.0, 12.0))
	var village := T.make_label("Emberfold", Color(1, 0.9, 0.7), 0)
	village.position = T.v3(layout.village) + Vector3(0, 6, 0)
	village.pixel_size = 0.015
	add_child(village)
	_spawn_entities()


func _environment() -> void:
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.22, 0.35, 0.62)
	sky_mat.sky_horizon_color = Color(0.78, 0.62, 0.55)
	sky_mat.ground_horizon_color = Color(0.4, 0.35, 0.3)
	sky_mat.sun_angle_max = 20
	var sky := Sky.new()
	sky.sky_material = sky_mat
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.8
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.glow_enabled = true
	env.glow_intensity = 0.4
	env.fog_enabled = true
	env.fog_light_color = Color(0.7, 0.65, 0.65)
	env.fog_density = 0.006
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	var sun := DirectionalLight3D.new()
	sun.light_color = Color(1.0, 0.9, 0.78)
	sun.light_energy = 1.25
	sun.rotation_degrees = Vector3(-38, -35, 0)
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 45.0
	add_child(sun)


func _spawn_entities() -> void:
	var dl_rec: Dictionary = Game.state.get_entity("demon_lord")
	if dl_rec.scene == SCENE_NAME:
		var dl = T.make_demon_lord()
		add_child(dl)
		dl.global_position = T.v3(dl_rec.pos) + Vector3(0, 0.3, 0) if not dl_rec.pos.is_empty() else T.v3(layout.portal_arrive) + Vector3(0, 0.5, 0)
		dl.rotation.y = float(dl_rec.yaw)
		bodies["demon_lord"] = dl
		Game.register_body("demon_lord", dl)
	for rec in Game.state.adventurers():
		_spawn_adventurer(rec)
	for i in int(Game.state.camp.alive):
		_spawn_goblin()


func _spawn_adventurer(rec: Dictionary) -> void:
	var a = T.make_adventurer(rec)
	add_child(a)
	if rec.pos.is_empty():
		var pts: Array = layout.wander
		rec.pos = pts[int(rec.home) % pts.size()]
	a.global_position = T.v3(rec.pos) + Vector3(0, 0.6, 0)
	a.rotation.y = float(rec.yaw)
	var tag := T.make_label("", Color(1, 1, 1), 2.25)
	a.add_child(tag)
	a.set_meta("tag", tag)
	a.add_to_group("interactable")
	var id: String = rec.id
	a.prompt_fn = func(by): return _adventurer_prompt(id, by)
	a.interact_fn = func(by): _adventurer_interact(id, by)
	bodies[id] = a
	if not rec.alive:
		a.pose_as_corpse()
		_update_tag(a, rec)
		return
	var ai = AdvAI.new()
	ai.actor = a
	ai.record = rec
	a.add_child(ai)
	a.died.connect(_on_adventurer_died)
	Game.register_body(id, a)
	_update_tag(a, rec)


func _adventurer_prompt(id: String, by) -> String:
	if by == null or by.kind != "demon_lord":
		return ""
	var rec: Dictionary = Game.state.get_entity(id)
	if not rec.alive:
		return "%s (dead, link severed)" % rec.name if Game.state.ended.has(id) else "%s (dead)" % rec.name
	return "Possess %s (Lv %d)" % [rec.name, rec.level]


func _adventurer_interact(id: String, _by) -> void:
	possess_requested.emit(id)


func _on_adventurer_died(actor, cause: String) -> void:
	var id: String = actor.entity_id
	var rec: Dictionary = Game.state.get_entity(id)
	rec.pos = Sim.arr(actor.global_position)
	Game.unregister_body(id)
	for ch in actor.get_children():
		if ch is AdvAI:
			ch.queue_free()
	Game.on_entity_died(id, cause)
	_update_tag(actor, rec)


func _spawn_goblin() -> void:
	var g = T.make_actor("goblin", "Goblin")
	g.max_hp = C.GOBLIN_HP
	g.hp = C.GOBLIN_HP
	g.damage = C.GOBLIN_DAMAGE
	add_child(g)
	var camp := T.v3(layout.camp)
	g.global_position = camp + Vector3(randf_range(-3, 3), 0.8, randf_range(-3, 3))
	var ai = GobAI.new()
	ai.actor = g
	ai.home = camp
	g.add_child(ai)
	g.died.connect(_on_goblin_died)
	goblins.append(g)


func _on_goblin_died(g, _cause: String) -> void:
	goblins.erase(g)
	Game.state.camp.alive = maxi(0, int(Game.state.camp.alive) - 1)
	var killer = g.last_attacker()
	if killer and is_instance_valid(killer) and killer.kind == "adventurer" and killer.entity_id != "":
		var rec: Dictionary = Game.state.get_entity(killer.entity_id)
		rec.kills = int(rec.kills) + 1
		Game.state.add_history(rec.id, "Slew a goblin.")
		if Sim.add_xp(Game.state, rec, C.XP_PER_GOBLIN):
			T.apply_adventurer_stats(killer, rec)
			Game.notify.emit("%s reached level %d!" % [rec.name, rec.level], "world")
	get_tree().create_timer(6.0).timeout.connect(func(): if is_instance_valid(g): g.queue_free())


func _update_tag(a, rec: Dictionary) -> void:
	var tag: Label3D = a.get_meta("tag")
	var link: String = Game.state.link_state(rec.id)
	var txt := "%s  Lv %d" % [rec.name, rec.level]
	if not rec.alive:
		txt = "%s  (fallen)" % rec.name
		tag.modulate = Color(0.6, 0.6, 0.6)
	elif link == "linked":
		txt += "  [linked]"
		tag.modulate = Color(0.85, 0.6, 1.0)
	else:
		tag.modulate = Color(1, 1, 1)
	tag.text = txt
	tag.visible = not a.player_controlled


func arrival_point() -> Vector3:
	return T.v3(layout.portal_arrive)


func sync_records() -> void:
	for id in bodies:
		var b = bodies[id]
		if not is_instance_valid(b):
			continue
		var rec: Dictionary = Game.state.get_entity(id)
		if rec.is_empty() or not rec.get("alive", false) or rec.scene != SCENE_NAME:
			continue
		rec.pos = Sim.arr(b.global_position)
		rec.yaw = b.rotation.y
		if rec.kind == "adventurer":
			rec.hp = b.hp


func _physics_process(delta: float) -> void:
	sync_records()
	_t += delta
	if goblins.size() < int(Game.state.camp.alive):
		_spawn_goblin()
	if int(_t * 2.0) != int((_t - delta) * 2.0):
		for id in bodies:
			if id != "demon_lord" and is_instance_valid(bodies[id]):
				_update_tag(bodies[id], Game.state.get_entity(id))
	for l in get_tree().get_nodes_in_group("flicker"):
		if is_ancestor_of(l):
			l.light_energy = l.get_meta("base_energy") * (0.8 + 0.2 * sin(_t * 11.0) * sin(_t * 4.1))


## Reconcile with state after background events (e.g. a death resolved by the simulation).
func refresh_from_state() -> void:
	for rec in Game.state.adventurers():
		var b = bodies.get(rec.id)
		if b and is_instance_valid(b) and not rec.alive and not b.dead:
			b.pose_as_corpse()
			Game.unregister_body(rec.id)


func teardown() -> void:
	sync_records()
	for id in bodies:
		Game.unregister_body(id)
	bodies.clear()
