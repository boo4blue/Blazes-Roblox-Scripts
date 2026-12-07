## Background (abstract) simulation for entities that are not loaded as live bodies, plus offline
## catch-up. Keeps adventurers living — travelling, working, resting, hunting, levelling and dying —
## while the player is in the castle or away from the game.
extends RefCounted

const C = preload("res://scripts/core/config.gd")
const Rules = preload("res://scripts/core/possession_rules.gd")

const ACTIVITIES := ["wander", "work", "rest", "hunt"]


static func v3(a: Array) -> Vector3:
	return Vector3(a[0], a[1], a[2]) if a.size() == 3 else Vector3.ZERO


static func arr(v: Vector3) -> Array:
	return [snappedf(v.x, 0.01), snappedf(v.y, 0.01), snappedf(v.z, 0.01)]


## Pick the next activity and its target point (used by both background sim and live AI).
static func choose_activity(e: Dictionary, layout: Dictionary, rng: RandomNumberGenerator) -> void:
	var hp_frac := float(e.hp) / float(maxi(1, e.max_hp))
	var act := "wander"
	if hp_frac < 0.5:
		act = "rest"
	else:
		var r := rng.randf()
		if r < C.AI_HUNT_CHANCE:
			act = "hunt"
		elif r < 0.5:
			act = "work"
		elif r < 0.65:
			act = "rest"
	e.activity = act
	e.activity_t = rng.randf_range(C.AI_ACTIVITY_MIN, C.AI_ACTIVITY_MAX)
	e.target = target_for(e, layout, rng)


static func target_for(e: Dictionary, layout: Dictionary, rng: RandomNumberGenerator) -> Array:
	match e.activity:
		"work":
			return layout.get("work", [0, 0, 0])
		"rest":
			var spots: Array = layout.get("rest_spots", [])
			return spots[int(e.home) % spots.size()] if spots.size() > 0 else [0, 0, 0]
		"hunt":
			var camp: Array = layout.get("camp", [0, 0, 0])
			var off := Vector3(rng.randf_range(-3, 3), 0, rng.randf_range(-3, 3))
			return arr(v3(camp) + off)
		_:
			var pts: Array = layout.get("wander", [[0, 0, 0]])
			return pts[rng.randi_range(0, pts.size() - 1)]


static func add_xp(state, e: Dictionary, amount: int) -> bool:
	e.xp = int(e.xp) + amount
	var leveled := false
	while int(e.xp) >= int(e.level) * C.XP_PER_LEVEL:
		e.xp = int(e.xp) - int(e.level) * C.XP_PER_LEVEL
		e.level = int(e.level) + 1
		e.max_hp = C.ADVENTURER_BASE_HP + C.ADVENTURER_HP_PER_LEVEL * (int(e.level) - 1)
		e.hp = e.max_hp
		leveled = true
		state.add_history(e.id, "Reached level %d." % e.level)
		state.log_event("level", "%s reached level %d." % [e.name, e.level], e.id)
	return leveled


## Advance the camp's goblin respawn (runs whether or not the region is loaded).
static func tick_camp(state, dt: float) -> void:
	if int(state.camp.alive) < C.GOBLIN_CAMP_SIZE:
		state.camp.respawn_t = float(state.camp.respawn_t) + dt
		if state.camp.respawn_t >= C.GOBLIN_RESPAWN_SECONDS:
			state.camp.respawn_t = 0.0
			state.camp.alive = int(state.camp.alive) + 1


## One background step. `live_ids` are simulated by live bodies and skipped here.
## Returns the possession-death rewards granted during this step.
static func tick(state, layout: Dictionary, dt: float, rng: RandomNumberGenerator, live_ids: Array) -> Array:
	var rewards: Array = []
	for id in state.entities:
		var e: Dictionary = state.entities[id]
		if e.kind != "adventurer" or not e.alive or live_ids.has(id):
			continue
		if e.pos.is_empty():
			var pts: Array = layout.get("wander", [[0, 0, 0]])
			e.pos = pts[int(e.home) % pts.size()]
		if e.target.is_empty():
			choose_activity(e, layout, rng)
		e.activity_t = float(e.activity_t) - dt
		var pos := v3(e.pos)
		var tgt := v3(e.target)
		var to := tgt - pos
		to.y = 0.0
		var dist := to.length()
		if dist > C.AI_ARRIVE_DIST:
			var step := minf(dist, C.WALK_SPEED * dt)
			pos += to / dist * step
			pos.y = lerpf(pos.y, tgt.y, clampf(step / maxf(dist, 0.01), 0.0, 1.0))
			e.yaw = atan2(-to.x, -to.z)
			e.pos = arr(pos)
		else:
			match e.activity:
				"rest":
					e.hp = mini(int(e.max_hp), int(e.hp) + int(ceil(C.HP_REGEN_RESTING * dt)))
				"hunt":
					if int(state.camp.alive) > 0:
						var dmg := C.BG_HUNT_DAMAGE_PER_SEC * dt * 4.0 / (float(e.level) + 3.0)
						e.hp = int(e.hp) - int(ceil(dmg * rng.randf_range(0.5, 1.5)))
						if rng.randf() < C.BG_HUNT_KILL_CHANCE_PER_SEC * dt * (1.0 + float(e.level) * 0.15):
							state.camp.alive = int(state.camp.alive) - 1
							e.kills = int(e.kills) + 1
							state.add_history(id, "Slew a goblin at the camp.")
							add_xp(state, e, C.XP_PER_GOBLIN)
						if int(e.hp) <= 0:
							var r := Rules.on_death(state, id, "slain by goblins", rng)
							if not r.is_empty():
								rewards.append(r)
							continue
						if float(e.hp) < 0.35 * float(e.max_hp):
							e.activity = "rest"
							e.target = target_for(e, layout, rng)
		if float(e.activity_t) <= 0.0:
			choose_activity(e, layout, rng)
	tick_camp(state, dt)
	return rewards


## Offline progression: simulate elapsed real time (capped) in coarse steps.
static func catch_up(state, layout: Dictionary, seconds: float, rng: RandomNumberGenerator) -> Dictionary:
	var sim := clampf(seconds, 0.0, C.OFFLINE_CATCHUP_CAP_SECONDS)
	var before_events: int = state.events.size()
	var rewards: Array = []
	var t := 0.0
	while t < sim:
		var dt := minf(C.OFFLINE_STEP, sim - t)
		rewards.append_array(tick(state, layout, dt, rng, []))
		state.game_time += dt
		t += dt
	var lines: Array = []
	for i in range(before_events, state.events.size()):
		lines.append(state.events[i].text)
	return {"simulated": sim, "rewards": rewards, "lines": lines}
