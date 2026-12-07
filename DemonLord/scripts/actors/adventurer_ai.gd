## Live AI for an adventurer body when the player is not inhabiting it. Reads and writes the same
## persistent record the background simulation uses, so behaviour is continuous across scene loads.
extends Node

const C = preload("res://scripts/core/config.gd")
const Sim = preload("res://scripts/core/world_sim.gd")

var actor  # Actor
var record: Dictionary
var _think := 0.0
var _enemy = null
var _regen_accum := 0.0


func _physics_process(delta: float) -> void:
	if actor == null or actor.dead or actor.player_controlled:
		return
	var layout: Dictionary = Game.world_layout
	if record.target.is_empty():
		Sim.choose_activity(record, layout, Game.rng)
	record.activity_t = float(record.activity_t) - delta
	_think -= delta
	if _think <= 0.0:
		_think = 0.3
		_enemy = _find_enemy()
	actor.activity_anim = ""
	if _enemy and is_instance_valid(_enemy) and not _enemy.dead:
		var d: Vector3 = _enemy.global_position - actor.global_position
		d.y = 0
		if d.length() > C.ATTACK_RANGE * 0.85:
			actor.set_move(d.normalized(), true)
		else:
			actor.set_move(Vector3.ZERO, false)
			actor.face_point(_enemy.global_position)
			actor.attack()
		return
	var tgt := Sim.v3(record.target)
	var to: Vector3 = tgt - actor.global_position
	to.y = 0
	if to.length() > C.AI_ARRIVE_DIST:
		actor.set_move(to.normalized(), false)
	else:
		actor.set_move(Vector3.ZERO, false)
		match record.activity:
			"work":
				actor.activity_anim = "work"
			"rest":
				_regen_accum += C.HP_REGEN_RESTING * delta
				if _regen_accum >= 1.0:
					actor.hp = mini(actor.max_hp, actor.hp + int(_regen_accum))
					_regen_accum = fmod(_regen_accum, 1.0)
			"wander":
				if record.activity_t > 4.0:
					record.target = Sim.target_for(record, layout, Game.rng)
	if record.activity_t <= 0.0 or (record.activity == "hunt" and actor.hp < actor.max_hp * 0.35):
		Sim.choose_activity(record, layout, Game.rng)


func _find_enemy():
	var best = null
	var best_d := C.AI_AGGRO_RANGE if record.activity == "hunt" else C.AI_AGGRO_RANGE * 0.5
	var attacker = actor.last_attacker()
	if attacker and is_instance_valid(attacker) and not attacker.dead and attacker.team != "demon":
		if attacker.global_position.distance_to(actor.global_position) < C.AI_GIVE_UP_RANGE:
			return attacker
	for a in actor.get_tree().get_nodes_in_group("actors"):
		if a.team != "goblin" or a.dead:
			continue
		var d: float = a.global_position.distance_to(actor.global_position)
		if d < best_d:
			best_d = d
			best = a
	return best
