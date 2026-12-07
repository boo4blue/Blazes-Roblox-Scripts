## Goblin camp monster AI: idle near the camp, attack adventurers who come close, return when leashed.
## Goblins serve the Demon Lord and never attack him.
extends Node

const C = preload("res://scripts/core/config.gd")

var actor
var home := Vector3.ZERO
var _think := 0.0
var _enemy = null
var _wander_t := 0.0
var _wander_to := Vector3.ZERO


func _physics_process(delta: float) -> void:
	if actor == null or actor.dead or actor.player_controlled:
		return
	_think -= delta
	if _think <= 0.0:
		_think = 0.35
		_enemy = _find_enemy()
	if _enemy and is_instance_valid(_enemy) and not _enemy.dead and _enemy.global_position.distance_to(home) < C.GOBLIN_LEASH:
		var d: Vector3 = _enemy.global_position - actor.global_position
		d.y = 0
		if d.length() > C.ATTACK_RANGE * 0.8:
			actor.set_move(d.normalized(), true)
		else:
			actor.set_move(Vector3.ZERO, false)
			actor.face_point(_enemy.global_position)
			actor.attack()
		return
	_wander_t -= delta
	if _wander_t <= 0.0:
		_wander_t = randf_range(3.0, 7.0)
		_wander_to = home + Vector3(randf_range(-4, 4), 0, randf_range(-4, 4))
	var to: Vector3 = _wander_to - actor.global_position
	to.y = 0
	actor.set_move(to.normalized() * 0.6 if to.length() > 0.8 else Vector3.ZERO, false)


func _find_enemy():
	var best = null
	var best_d := C.AI_AGGRO_RANGE
	for a in actor.get_tree().get_nodes_in_group("actors"):
		if a.team != "adventurer" or a.dead:
			continue
		var d: float = a.global_position.distance_to(actor.global_position)
		if d < best_d:
			best_d = d
			best = a
	return best
