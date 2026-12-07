## A physical being: the Demon Lord, an adventurer or a goblin. Driven by either a PlayerController
## or an AI node through the same small API (set_move / jump / attack), so possession simply swaps
## who drives the same body — never a copy.
extends CharacterBody3D

const C = preload("res://scripts/core/config.gd")

signal died(actor, cause: String)
signal damaged(actor, amount: int)

var entity_id: String = ""  # persistent id ("" for non-persistent goblins)
var kind: String = ""  # demon_lord | adventurer | goblin
var team: String = ""
var display_name: String = ""
var max_hp: int = 100
var hp: int = 100
var damage: int = 10
var invulnerable := false
var dead := false
var player_controlled := false
var activity_anim := ""  # "work" | "sit" | "" — looping pose used when standing still

var model: Node3D
var anim: AnimationPlayer
var _move := Vector3.ZERO
var _run := false
var _attack_cd := 0.0
var _attack_t := -1.0
var _hit_done := false
var _hit_flash := 0.0
var _last_attacker: Node = null

const LOOPING := ["idle", "walk", "run", "work", "sit"]


func setup(p_kind: String, scene: PackedScene, scale_f: float = 1.0) -> void:
	kind = p_kind
	team = {"demon_lord": "demon", "adventurer": "adventurer", "goblin": "goblin"}[kind]
	add_to_group("actors")
	model = scene.instantiate()
	model.scale = Vector3.ONE * scale_f
	add_child(model)
	anim = _find_anim(model)
	if anim:
		for a in LOOPING:
			if anim.has_animation(a):
				anim.get_animation(a).loop_mode = Animation.LOOP_LINEAR
		anim.play("idle")
	var col := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	var h := 1.8 * scale_f * (1.12 if kind == "demon_lord" else (0.72 if kind == "goblin" else 1.0))
	cap.radius = 0.32 * scale_f * (0.9 if kind == "goblin" else 1.0)
	cap.height = h
	col.shape = cap
	col.position.y = h * 0.5
	add_child(col)
	collision_layer = 2
	collision_mask = 1 | 2
	floor_snap_length = 0.4
	floor_max_angle = deg_to_rad(50)


func _find_anim(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n
	for ch in n.get_children():
		var a := _find_anim(ch)
		if a:
			return a
	return null


## Recolour a named material (e.g. adventurer tunic) on this instance only.
func tint_material(mat_name: String, color: Color) -> void:
	for mi in model.find_children("*", "MeshInstance3D", true, false):
		var m: Mesh = mi.mesh
		for s in m.get_surface_count():
			var mat := m.surface_get_material(s)
			if mat and mat.resource_name == mat_name:
				var dup: StandardMaterial3D = mat.duplicate()
				dup.albedo_color = color
				mi.set_surface_override_material(s, dup)


func set_model_visible(v: bool) -> void:
	model.visible = v


# ------------------------------------------------------------------ control API
func set_move(dir: Vector3, run: bool) -> void:
	_move = Vector3(dir.x, 0, dir.z)
	if _move.length() > 1.0:
		_move = _move.normalized()
	_run = run


func jump() -> void:
	if is_on_floor() and not dead:
		velocity.y = C.JUMP_VELOCITY


func attack() -> void:
	if dead or _attack_cd > 0.0:
		return
	_attack_cd = C.ATTACK_COOLDOWN
	_attack_t = 0.0
	_hit_done = false
	if anim and anim.has_animation("attack"):
		anim.stop()
		anim.play("attack", 0.08, 1.25)


func face_point(p: Vector3) -> void:
	var d := p - global_position
	d.y = 0
	if d.length() > 0.01:
		rotation.y = atan2(-d.x, -d.z)


func forward() -> Vector3:
	return -global_transform.basis.z


func is_hostile(other) -> bool:
	if other == self or other.dead:
		return false
	if player_controlled:
		return other.team != "demon"  # you may strike anything except the Demon Lord himself
	match team:
		"demon":
			return true
		"adventurer":
			return other.team == "goblin"
		"goblin":
			return other.team == "adventurer"
	return false


func take_damage(amount: int, attacker: Node = null, cause: String = "") -> void:
	if dead or invulnerable:
		return
	hp = maxi(0, hp - amount)
	_last_attacker = attacker
	_hit_flash = 0.15
	damaged.emit(self, amount)
	if hp <= 0:
		_die(cause if cause != "" else ("slain by %s" % attacker.display_name if attacker else "slain"))
	elif anim and _attack_t < 0.0 and anim.has_animation("hit"):
		anim.play("hit", 0.05)


func kill(cause: String) -> void:
	if not dead:
		hp = 0
		_die(cause)


func _die(cause: String) -> void:
	dead = true
	_move = Vector3.ZERO
	collision_layer = 0
	if anim and anim.has_animation("death"):
		anim.play("death", 0.1)
	died.emit(self, cause)


## Show an already-dead body lying where it fell (used when reloading a scene).
func pose_as_corpse() -> void:
	dead = true
	hp = 0
	collision_layer = 0
	if anim and anim.has_animation("death"):
		anim.play("death")
		anim.seek(anim.get_animation("death").length, true)
		anim.pause()


func last_attacker() -> Node:
	return _last_attacker


# ------------------------------------------------------------------ physics + animation
func _physics_process(delta: float) -> void:
	if not is_on_floor():
		velocity.y -= C.GRAVITY * delta
	var speed := (C.RUN_SPEED if _run else C.WALK_SPEED) * (C.DEMON_LORD_SPEED_MULT if kind == "demon_lord" else 1.0)
	var attacking := _attack_t >= 0.0
	var mv := Vector3.ZERO if (dead or attacking) else _move
	var target_v := mv * speed
	var accel := 14.0 if is_on_floor() else 4.0
	velocity.x = move_toward(velocity.x, target_v.x, accel * speed * delta)
	velocity.z = move_toward(velocity.z, target_v.z, accel * speed * delta)
	if mv.length() > 0.05:
		var want := atan2(-mv.x, -mv.z)
		rotation.y = lerp_angle(rotation.y, want, clampf(C.TURN_SPEED * delta, 0.0, 1.0))
	move_and_slide()
	if global_position.y < -40.0:  # fell out of the world: put back on top
		global_position.y = 20.0
		velocity = Vector3.ZERO

	_attack_cd = maxf(0.0, _attack_cd - delta)
	if attacking:
		_attack_t += delta
		if not _hit_done and _attack_t >= C.ATTACK_HIT_DELAY:
			_hit_done = true
			_apply_hit()
		if _attack_t >= C.ATTACK_COOLDOWN * 0.9:
			_attack_t = -1.0
	_update_anim(mv)


func _apply_hit() -> void:
	for a in get_tree().get_nodes_in_group("actors"):
		if not is_hostile(a):
			continue
		var d: Vector3 = a.global_position - global_position
		d.y = 0
		if d.length() > C.ATTACK_RANGE + 0.3:
			continue
		if d.length() > 0.3 and forward().dot(d.normalized()) < C.ATTACK_ARC_DOT:
			continue
		a.take_damage(damage, self)


func _update_anim(mv: Vector3) -> void:
	if anim == null or dead:
		return
	if _attack_t >= 0.0:
		return
	if anim.current_animation == "hit" and anim.is_playing():
		return
	var want := "idle"
	if not is_on_floor() and velocity.y > 0.5:
		want = "jump"
	elif mv.length() > 0.05:
		want = "run" if _run else "walk"
	elif activity_anim != "":
		want = activity_anim
	if anim.current_animation != want:
		anim.play(want, 0.18)


# ------------------------------------------------------------------ interaction (possession prompts etc.)
var prompt_fn: Callable
var interact_fn: Callable


func get_prompt(by) -> String:
	return prompt_fn.call(by) if prompt_fn.is_valid() else ""


func interact(by) -> void:
	if interact_fn.is_valid():
		interact_fn.call(by)


func interact_point() -> Vector3:
	return global_position + Vector3(0, 0.9, 0)
