## Headless rules tests. Run:  godot --headless --path . -s res://tests/test_runner.gd
extends SceneTree

const C = preload("res://scripts/core/config.gd")
const WorldState = preload("res://scripts/core/world_state.gd")
const Rules = preload("res://scripts/core/possession_rules.gd")
const Saves = preload("res://scripts/core/save_service.gd")
const Sim = preload("res://scripts/core/world_sim.gd")
const RewardTable = preload("res://scripts/core/reward_table.gd")

const TEST_SAVE := "user://test_save.json"
const TEST_BAK := "user://test_save.bak.json"

var failures := 0
var passes := 0


func _init() -> void:
	var tests := [
		"test_possess_release_repossess", "test_death_rewards_exactly_once", "test_dead_cannot_be_possessed",
		"test_unlinked_death_gives_nothing", "test_save_load_roundtrip", "test_load_drops_links_to_dead",
		"test_background_death_of_linked_grants_reward", "test_reward_tiers_scale_with_level",
		"test_backup_used_when_main_corrupt",
	]
	for t in tests:
		call(t)
	print("\n%d passed, %d failed" % [passes, failures])
	quit(1 if failures > 0 else 0)


func check(cond: bool, what: String) -> void:
	if cond:
		passes += 1
		print("  ok   ", what)
	else:
		failures += 1
		print("  FAIL ", what)


func _world() -> RefCounted:
	return WorldState.new_world(1000.0)


func _first_adv(s) -> String:
	return s.adventurers()[0].id


func _rng(seed_v: int) -> RandomNumberGenerator:
	var r := RandomNumberGenerator.new()
	r.seed = seed_v
	return r


func test_possess_release_repossess() -> void:
	print("possess / release / repossess")
	var s = _world()
	var id := _first_adv(s)
	var r: Dictionary = Rules.possess(s, id)
	check(r.ok and r.first, "first possession succeeds and is marked first")
	check(s.controlled_id == id, "player controls that exact entity")
	check(s.link_state(id) == "linked", "link created")
	check(not Rules.possess(s, id).ok, "cannot possess the body you already inhabit")
	check(Rules.release(s).ok, "release succeeds")
	check(s.controlled_id == WorldState.DEMON_LORD_ID, "control returns to the Demon Lord")
	check(s.link_state(id) == "linked", "link persists after release")
	check(s.get_entity(id).alive, "released adventurer still alive")
	r = Rules.possess(s, id)
	check(r.ok and not r.first, "repossession works and is not 'first'")
	check(not Rules.release(_world()).ok, "release with nobody possessed is rejected")


func test_death_rewards_exactly_once() -> void:
	print("death -> link severed -> exactly one reward")
	var s = _world()
	var id := _first_adv(s)
	Rules.possess(s, id)
	var before := {"souls": s.souls, "inv": s.inventory.size(), "skills": s.skills.size(), "titles": s.titles.size()}
	var reward: Dictionary = Rules.on_death(s, id, "test", _rng(7))
	check(not reward.is_empty(), "a reward was granted")
	check(s.link_state(id) == "severed", "link severed")
	check(not s.links.has(id), "link removed from active links")
	check(s.controlled_id == WorldState.DEMON_LORD_ID, "control returned to the Demon Lord")
	var gained: int = int(s.souls != before.souls) + (s.inventory.size() - before.inv) + (s.skills.size() - before.skills) + (s.titles.size() - before.titles)
	check(gained == 1, "exactly one reward applied (got %d)" % gained)
	var again: Dictionary = Rules.on_death(s, id, "test again", _rng(8))
	check(again.is_empty(), "second death call grants nothing")
	check(s.rewards.size() == 1, "rewards ledger holds one entry")


func test_dead_cannot_be_possessed() -> void:
	print("dead adventurer cannot be possessed")
	var s = _world()
	var id := _first_adv(s)
	Rules.possess(s, id)
	Rules.on_death(s, id, "test", _rng(1))
	var chk: Dictionary = Rules.can_possess(s, id)
	check(not chk.ok, "can_possess rejects the dead")
	check(chk.reason.contains("severed"), "reason explains the link is severed")
	check(not Rules.possess(s, id).ok, "possess rejects the dead")
	check(not Rules.possess(s, WorldState.DEMON_LORD_ID).ok, "the Demon Lord is not a possession target")


func test_unlinked_death_gives_nothing() -> void:
	print("death without a link")
	var s = _world()
	var id := _first_adv(s)
	var souls: int = s.souls
	check(Rules.on_death(s, id, "test", _rng(2)).is_empty(), "no reward for an unlinked death")
	check(s.souls == souls and s.inventory.is_empty(), "nothing granted")
	check(not s.get_entity(id).alive, "still marked dead")


func test_save_load_roundtrip() -> void:
	print("save / load round trip")
	var s = _world()
	var ids: Array = s.adventurers().map(func(e): return e.id)
	Rules.possess(s, ids[0])
	Rules.release(s)
	Rules.possess(s, ids[1])
	Rules.on_death(s, ids[1], "test", _rng(3))
	Rules.possess(s, ids[2])
	s.doors["castle_main"] = true
	s.camera_mode = 2
	s.get_entity(ids[0]).pos = [1.5, 0.0, -2.25]
	check(Saves.save(s, TEST_SAVE, TEST_BAK), "save written")
	var l = Saves.load_state(TEST_SAVE, TEST_BAK)
	check(l != null, "save loaded")
	check(l.controlled_id == ids[2], "controlled entity restored")
	check(l.link_state(ids[0]) == "linked", "persistent link restored")
	check(l.link_state(ids[1]) == "severed", "severed link restored")
	check(not l.get_entity(ids[1]).alive, "dead adventurer stays dead")
	check(not Rules.can_possess(l, ids[1]).ok, "dead adventurer still cannot be possessed after load")
	check(l.rewards.has(ids[1]) and l.rewards.size() == 1, "reward ledger restored")
	check(Rules.on_death(l, ids[1], "again", _rng(4)).is_empty(), "no second reward after reload")
	check(l.souls == s.souls and l.inventory.size() == s.inventory.size(), "treasury restored")
	check(l.doors.get("castle_main", false) == true, "door state restored")
	check(l.camera_mode == 2, "camera mode restored")
	check(typeof(l.get_entity(ids[0]).level) == TYPE_INT, "ints normalised after JSON")
	check(Vector3(l.get_entity(ids[0]).pos[0], 0, l.get_entity(ids[0]).pos[2]).is_equal_approx(Vector3(1.5, 0, -2.25)), "position restored")


func test_load_drops_links_to_dead() -> void:
	print("load sanitises impossible states")
	var s = _world()
	var id := _first_adv(s)
	var d: Dictionary = s.to_dict()
	d.links = [id]
	d.controlled_id = id
	d.entities[id].alive = false
	var l = WorldState.from_dict(JSON.parse_string(JSON.stringify(d)))
	check(not l.links.has(id), "link to a dead entity dropped")
	check(l.controlled_id == WorldState.DEMON_LORD_ID, "control of a dead body falls back to the Demon Lord")


func test_background_death_of_linked_grants_reward() -> void:
	print("background simulation death")
	var s = _world()
	var id := _first_adv(s)
	Rules.possess(s, id)
	Rules.release(s)
	var e: Dictionary = s.get_entity(id)
	e.pos = [0, 0, 0]
	e.target = [0, 0, 0]
	e.activity = "hunt"
	e.activity_t = 9999.0
	e.hp = 1
	var layout := {"wander": [[0, 0, 0]], "work": [[0, 0, 0]], "rest_spots": [[0, 0, 0]], "camp": [0, 0, 0]}
	var rewards: Array = Sim.tick(s, layout, 1.0, _rng(5), [])
	check(not e.alive, "linked adventurer died while away")
	check(rewards.size() == 1, "background death produced exactly one reward")
	check(s.link_state(id) == "severed", "link severed by background death")
	rewards = Sim.tick(s, layout, 1.0, _rng(6), [])
	check(rewards.is_empty(), "no repeat reward on later ticks")
	var live := _world()
	var lid := _first_adv(live)
	live.get_entity(lid).hp = 1
	live.get_entity(lid).activity = "hunt"
	live.get_entity(lid).pos = [0, 0, 0]
	live.get_entity(lid).target = [0, 0, 0]
	live.get_entity(lid).activity_t = 9999.0
	Sim.tick(live, layout, 1.0, _rng(5), [lid])
	check(live.get_entity(lid).alive, "live (loaded) bodies are not touched by background simulation")


func test_reward_tiers_scale_with_level() -> void:
	print("reward scaling")
	var lo: Array = RewardTable.tier_weights(1)
	var hi: Array = RewardTable.tier_weights(10)
	var lo_tot := 0.0
	var hi_tot := 0.0
	for w in lo:
		lo_tot += w
	for w in hi:
		hi_tot += w
	check(hi[4] / hi_tot > lo[4] / lo_tot, "legendary chance rises with level")
	check(hi[0] / hi_tot < lo[0] / lo_tot, "common chance falls with level")
	var rng := _rng(11)
	var avg_lo := 0.0
	var avg_hi := 0.0
	for i in 400:
		avg_lo += RewardTable.roll(1, rng).tier
		avg_hi += RewardTable.roll(10, rng).tier
	check(avg_hi > avg_lo, "average tier higher for high-level adventurers (%.2f vs %.2f)" % [avg_hi / 400.0, avg_lo / 400.0])


func test_backup_used_when_main_corrupt() -> void:
	print("save backup fallback")
	var s = _world()
	s.souls = 777
	Saves.save(s, TEST_SAVE, TEST_BAK)
	s.souls = 888
	Saves.save(s, TEST_SAVE, TEST_BAK)  # previous (777) becomes the backup
	var f := FileAccess.open(TEST_SAVE, FileAccess.WRITE)
	f.store_string("{ corrupt")
	f.close()
	var l = Saves.load_state(TEST_SAVE, TEST_BAK)
	check(l != null and l.souls == 777, "falls back to the backup when the main save is corrupt")
