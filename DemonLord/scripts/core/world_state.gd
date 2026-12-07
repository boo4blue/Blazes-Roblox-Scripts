## Persistent world state. The single source of truth for every entity, independent of cameras
## and of which scene is loaded. Pure data + (de)serialisation; no nodes.
extends RefCounted

const C = preload("res://scripts/core/config.gd")

const DEMON_LORD_ID := "demon_lord"

var version: int = C.SAVE_VERSION
var created_unix: float = 0.0
var saved_unix: float = 0.0
var game_time: float = 0.0  # seconds of world time
var souls: int = 0
var gold: int = 0
var inventory: Array = []  # [{uid, name, kind, tier, source}]
var skills: Array = []  # [String]
var titles: Array = []  # [String]
var entities: Dictionary = {}  # id -> record Dictionary
var doors: Dictionary = {}  # door_id -> bool open
## Possession. `links` = adventurers the Demon Lord is linked to (persist through unpossession).
## `ended` = links severed by death (permanent). `rewards` = entity id -> reward granted (exactly once).
var links: Array = []
var ended: Array = []
var rewards: Dictionary = {}
var controlled_id: String = DEMON_LORD_ID
var camera_mode: int = 1  # 0 = first, 1 = third, 2 = top-down
var camp: Dictionary = {"alive": C.GOBLIN_CAMP_SIZE, "respawn_t": 0.0}
var events: Array = []  # [{t, type, text, id}]
var id_counter: int = 0


static func new_world(seed_unix: float) -> RefCounted:
	var s = load("res://scripts/core/world_state.gd").new()
	s.created_unix = seed_unix
	s.saved_unix = seed_unix
	s.souls = C.START_SOULS
	s.entities[DEMON_LORD_ID] = {
		"id": DEMON_LORD_ID, "kind": "demon_lord", "name": "The Demon Lord", "alive": true,
		"scene": "castle", "pos": [], "yaw": 0.0,
	}
	var home := 0
	for a in C.START_ADVENTURERS:
		var id: String = s.new_id("adv")
		var hp: int = C.ADVENTURER_BASE_HP + C.ADVENTURER_HP_PER_LEVEL * (int(a.level) - 1)
		s.entities[id] = {
			"id": id, "kind": "adventurer", "name": a.name, "cls": a.cls, "level": a.level, "xp": 0,
			"hp": hp, "max_hp": hp, "alive": true, "scene": "world", "pos": [], "yaw": 0.0,
			"activity": "wander", "activity_t": 0.0, "target": [], "home": home,
			"tunic": [a.tunic.r, a.tunic.g, a.tunic.b], "hair": [a.hair.r, a.hair.g, a.hair.b],
			"kills": 0, "history": [],
		}
		s.add_history(id, "Arrived in the village of Emberfold.")
		home += 1
	s.log_event("world", "The Demon Lord awakens in an empty castle.", DEMON_LORD_ID)
	return s


func new_id(prefix: String) -> String:
	id_counter += 1
	return "%s_%d_%04d" % [prefix, int(created_unix) % 100000, id_counter]


func get_entity(id: String) -> Dictionary:
	return entities.get(id, {})


func adventurers() -> Array:
	var out: Array = []
	for id in entities:
		if entities[id].kind == "adventurer":
			out.append(entities[id])
	out.sort_custom(func(a, b): return a.name < b.name)
	return out


func is_linked(id: String) -> bool:
	return links.has(id)


func link_state(id: String) -> String:
	if ended.has(id):
		return "severed"
	if links.has(id):
		return "linked"
	return "none"


func log_event(type: String, text: String, id: String = "") -> void:
	events.append({"t": game_time, "type": type, "text": text, "id": id})
	if events.size() > 300:
		events = events.slice(events.size() - 300)


func add_history(id: String, text: String) -> void:
	var e: Dictionary = entities.get(id, {})
	if e.is_empty():
		return
	e.history.append({"t": game_time, "text": text})
	if e.history.size() > 40:
		e.history = e.history.slice(e.history.size() - 40)


func to_dict() -> Dictionary:
	return {
		"version": version, "created_unix": created_unix, "saved_unix": saved_unix,
		"game_time": game_time, "souls": souls, "gold": gold, "inventory": inventory,
		"skills": skills, "titles": titles, "entities": entities, "doors": doors,
		"links": links, "ended": ended, "rewards": rewards, "controlled_id": controlled_id,
		"camera_mode": camera_mode, "camp": camp, "events": events, "id_counter": id_counter,
	}


static func from_dict(d: Dictionary) -> RefCounted:
	var s = load("res://scripts/core/world_state.gd").new()
	s.version = int(d.get("version", C.SAVE_VERSION))
	s.created_unix = float(d.get("created_unix", 0.0))
	s.saved_unix = float(d.get("saved_unix", 0.0))
	s.game_time = float(d.get("game_time", 0.0))
	s.souls = int(d.get("souls", 0))
	s.gold = int(d.get("gold", 0))
	s.inventory = d.get("inventory", [])
	s.skills = d.get("skills", [])
	s.titles = d.get("titles", [])
	s.entities = d.get("entities", {})
	s.doors = d.get("doors", {})
	s.links = d.get("links", [])
	s.ended = d.get("ended", [])
	s.rewards = d.get("rewards", {})
	s.controlled_id = str(d.get("controlled_id", DEMON_LORD_ID))
	s.camera_mode = int(d.get("camera_mode", 1))
	s.camp = d.get("camp", {"alive": C.GOBLIN_CAMP_SIZE, "respawn_t": 0.0})
	s.events = d.get("events", [])
	s.id_counter = int(d.get("id_counter", 0))
	# JSON turns ints into floats: normalise the fields logic compares as ints
	for id in s.entities:
		var e: Dictionary = s.entities[id]
		for k in ["level", "xp", "hp", "max_hp", "home", "kills"]:
			if e.has(k):
				e[k] = int(e[k])
	s.camp["alive"] = int(s.camp.get("alive", C.GOBLIN_CAMP_SIZE))
	# A dead entity can never hold a live link, whatever the file says.
	for id in s.links.duplicate():
		if not s.entities.has(id) or not s.entities[id].get("alive", false):
			s.links.erase(id)
	if not s.entities.has(s.controlled_id) or not s.entities[s.controlled_id].get("alive", false):
		s.controlled_id = DEMON_LORD_ID
	return s
