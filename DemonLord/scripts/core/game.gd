## Autoload "Game": owns the WorldState, ties together saving, possession, background simulation
## and death handling. Scene code calls into here; it never edits possession state itself.
extends Node

const C = preload("res://scripts/core/config.gd")
const WorldState = preload("res://scripts/core/world_state.gd")
const Rules = preload("res://scripts/core/possession_rules.gd")
const Sim = preload("res://scripts/core/world_sim.gd")
const Saves = preload("res://scripts/core/save_service.gd")

signal state_replaced  # whole world reloaded (load / reset): rebuild everything
signal control_changed  # possessed / released / died
signal notify(text: String, kind: String)  # kind: info | danger | reward | world
signal reward_granted(reward: Dictionary)
signal entity_died(id: String)

var state = null
var world_layout: Dictionary = {}
var castle_layout: Dictionary = {}
var rng := RandomNumberGenerator.new()
var live_bodies: Dictionary = {}  # id -> Actor node currently simulated in a loaded scene
var offline_report: Dictionary = {}
var _bg_accum := 0.0
var _autosave_accum := 0.0


func _ready() -> void:
	rng.randomize()
	world_layout = _read_json("res://art/models/world_layout.json")
	castle_layout = _read_json("res://art/models/castle_layout.json")
	get_tree().set_auto_accept_quit(false)
	var loaded = Saves.load_state()
	if loaded:
		state = loaded
		var away := Time.get_unix_time_from_system() - float(state.saved_unix)
		if away > 10.0:
			offline_report = Sim.catch_up(state, world_layout, away, rng)
			offline_report["away"] = away
			for r in offline_report.rewards:
				reward_granted.emit.call_deferred(r)
	else:
		state = WorldState.new_world(Time.get_unix_time_from_system())
		Sim.tick(state, world_layout, 0.01, rng, [])  # give everyone a starting activity
		save_now()


func _read_json(path: String) -> Dictionary:
	var text := FileAccess.get_file_as_string(path)
	var d = JSON.parse_string(text)
	return d if typeof(d) == TYPE_DICTIONARY else {}


func _process(delta: float) -> void:
	if state == null:
		return
	state.game_time += delta
	_bg_accum += delta
	if _bg_accum >= C.BG_TICK:
		var live: Array = live_bodies.keys()
		var rewards := Sim.tick(state, world_layout, _bg_accum, rng, live)
		_bg_accum = 0.0
		for r in rewards:
			_announce_reward(r)
			control_changed.emit()
	_autosave_accum += delta
	if _autosave_accum >= C.AUTOSAVE_SECONDS:
		_autosave_accum = 0.0
		save_now()


func _notification(what: int) -> void:
	if what == NOTIFICATION_WM_CLOSE_REQUEST:
		save_now()
		get_tree().quit()
	elif what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		save_now()


# ------------------------------------------------------------------ possession
func possess(id: String) -> bool:
	var res := Rules.possess(state, id)
	if not res.ok:
		notify.emit(res.reason, "danger")
		return false
	var e: Dictionary = state.get_entity(id)
	notify.emit(("You seize the body of %s." if res.first else "You return to %s.") % e.name, "info")
	save_now()
	control_changed.emit()
	return true


func release() -> bool:
	var e: Dictionary = state.get_entity(state.controlled_id)
	var res := Rules.release(state)
	if not res.ok:
		return false
	notify.emit("You release %s. They live on; the link remains." % e.get("name", "?"), "info")
	save_now()
	control_changed.emit()
	return true


func can_possess(id: String) -> Dictionary:
	return Rules.can_possess(state, id)


## Every persistent entity death goes through here (live bodies call it).
func on_entity_died(id: String, cause: String) -> void:
	var was_controlled: bool = state.controlled_id == id
	var reward := Rules.on_death(state, id, cause, rng)
	var e: Dictionary = state.get_entity(id)
	entity_died.emit(id)
	if not reward.is_empty():
		_announce_reward(reward)
	elif e.get("kind", "") == "adventurer":
		notify.emit("%s has died." % e.name, "world")
	save_now()
	if was_controlled or not reward.is_empty():
		control_changed.emit()


func _announce_reward(r: Dictionary) -> void:
	notify.emit("Link to %s severed forever." % r.source_name, "danger")
	notify.emit("Reward claimed: %s  [%s]" % [r.name, r.tier_name], "reward")
	reward_granted.emit(r)


func set_door(door_id: String, open: bool) -> void:
	state.doors[door_id] = open
	save_now()


# ------------------------------------------------------------------ saving
func save_now() -> void:
	if state:
		Saves.save(state)


func load_now() -> bool:
	var s = Saves.load_state()
	if s == null:
		notify.emit("No save found.", "danger")
		return false
	state = s
	live_bodies.clear()
	notify.emit("World loaded from save.", "info")
	state_replaced.emit()
	return true


func reset_world() -> void:
	Saves.delete_saves()
	state = WorldState.new_world(Time.get_unix_time_from_system())
	Sim.tick(state, world_layout, 0.01, rng, [])
	live_bodies.clear()
	save_now()
	notify.emit("A new world begins.", "info")
	state_replaced.emit()


func register_body(id: String, body: Node) -> void:
	live_bodies[id] = body


func unregister_body(id: String) -> void:
	live_bodies.erase(id)
