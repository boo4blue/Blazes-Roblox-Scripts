## Root of the running game. Owns the camera rig, player controller and UI, and loads whichever
## level the controlled entity lives in. All persistent decisions go through the Game autoload.
extends Node

const C = preload("res://scripts/core/config.gd")
const WorldState = preload("res://scripts/core/world_state.gd")
const UI = preload("res://scripts/ui/ui_theme.gd")
const CastleScript = preload("res://scripts/world/castle_level.gd")
const RegionScript = preload("res://scripts/world/region_level.gd")
const RigScript = preload("res://scripts/actors/camera_rig.gd")
const ControllerScript = preload("res://scripts/actors/player_controller.gd")
const TouchScript = preload("res://scripts/ui/touch_controls.gd")
const HudScript = preload("res://scripts/ui/hud.gd")
const ObsScript = preload("res://scripts/ui/observation_panel.gd")
const MenuScript = preload("res://scripts/ui/menu_panel.gd")

const CAM_SHORT := ["1st", "3rd", "Top"]

var level: Node3D = null
var level_name := ""
var rig
var controller
var touch
var hud
var obs_panel
var menu_panel
var watching_id := ""
var _death_t := 0.0  # > 0 while the camera lingers on a body that just died


func _ready() -> void:
	rig = RigScript.new()
	add_child(rig)
	controller = ControllerScript.new()
	controller.rig = rig
	add_child(controller)

	var layer := CanvasLayer.new()
	add_child(layer)
	var root := Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.theme = UI.make()
	layer.add_child(root)
	touch = TouchScript.new()
	root.add_child(touch)
	controller.touch = touch
	hud = HudScript.new()
	root.add_child(hud)
	obs_panel = ObsScript.new()
	obs_panel.visible = false
	root.add_child(obs_panel)
	menu_panel = MenuScript.new()
	menu_panel.visible = false
	root.add_child(menu_panel)

	touch.action.connect(_on_touch_action)
	controller.interact_target_changed.connect(func(_n, prompt): touch.set_interact(prompt))
	hud.menu_pressed.connect(_open_menu)
	hud.stop_watching.connect(_stop_watching)
	hud.possess_watched.connect(func(): if watching_id != "": _possess(watching_id))
	obs_panel.closed.connect(_close_panels)
	obs_panel.possess.connect(func(id): _close_panels(); _possess(id))
	obs_panel.watch.connect(func(id): _close_panels(); _watch(id))
	menu_panel.closed.connect(_close_panels)

	Game.notify.connect(func(t, k): hud.notify(t, k))
	Game.reward_granted.connect(_on_reward)
	Game.control_changed.connect(_on_control_changed)
	Game.state_replaced.connect(_on_state_replaced)
	Game.entity_died.connect(_on_entity_died)

	rig.set_mode(clampi(Game.state.camera_mode, 0, 2))
	touch.set_cam_label(CAM_SHORT[rig.mode])
	_sync_scene(true)
	_show_offline_report()


# ------------------------------------------------------------------ scenes
func _desired_scene() -> String:
	if watching_id != "":
		return "world"
	var rec: Dictionary = Game.state.get_entity(Game.state.controlled_id)
	return str(rec.get("scene", "castle"))


func _sync_scene(force := false, sync_old := true) -> void:
	var want := _desired_scene()
	if force or want != level_name:
		_load_level(want, sync_old)
	_attach_control()


func _load_level(scene_name: String, sync_old := true) -> void:
	controller.set_actor(null)
	rig.set_target(null)
	touch.set_interact("")
	if level:
		if sync_old:
			level.teardown()
		remove_child(level)
		level.queue_free()
	level = (CastleScript if scene_name == "castle" else RegionScript).new()
	level.name = "Level_" + scene_name
	add_child(level)
	level.build()
	level_name = scene_name
	level.travel_requested.connect(_on_travel)
	if scene_name == "castle":
		level.observe_requested.connect(_open_observation)
	else:
		level.possess_requested.connect(_possess)


func _attach_control() -> void:
	if watching_id != "":
		var wb = level.bodies.get(watching_id)
		controller.set_actor(null)
		controller.enabled = false
		rig.set_target(wb)
		touch.visible = false
		_update_watch_bar()
		return
	hud.show_watch("", false)
	var body = level.bodies.get(Game.state.controlled_id)
	controller.set_actor(body)
	rig.set_target(body)
	var panel_open: bool = obs_panel.visible or menu_panel.visible
	controller.enabled = body != null and not panel_open
	touch.visible = body != null and not panel_open
	touch.set_release(Game.state.controlled_id != WorldState.DEMON_LORD_ID)


# ------------------------------------------------------------------ possession flow
func _possess(id: String) -> void:
	if not Game.possess(id):
		return
	watching_id = ""
	_sync_scene()


func _release() -> void:
	if Game.release():
		_sync_scene()


func _on_control_changed() -> void:
	# The body we were driving died: linger on it, then return to the Demon Lord.
	var a = controller.actor
	if a and is_instance_valid(a) and a.dead and a.entity_id != Game.state.controlled_id:
		controller.set_actor(null)
		controller.enabled = false
		touch.visible = false
		touch.reset_touches()
		_death_t = C.DEATH_CAM_SECONDS
		return
	if _death_t <= 0.0 and level and watching_id == "":
		if a == null or not is_instance_valid(a) or a.entity_id != Game.state.controlled_id:
			_sync_scene()
		else:
			touch.set_release(Game.state.controlled_id != WorldState.DEMON_LORD_ID)
	if level and level.has_method("refresh_from_state"):
		level.refresh_from_state()


func _on_reward(r: Dictionary) -> void:
	hud.show_banner("LINK SEVERED", "%s has died.\nYour reward: %s  [%s]" % [r.source_name, r.name, r.tier_name],
		UI.DANGER, C.DEATH_CAM_SECONDS + 1.6)


func _on_entity_died(id: String) -> void:
	if id == watching_id:
		hud.notify("The soul you were watching has fallen.", "danger")
		_update_watch_bar()


func _on_travel(by) -> void:
	if by == null or by != controller.actor or by.kind != "demon_lord":
		return
	var rec: Dictionary = Game.state.get_entity(WorldState.DEMON_LORD_ID)
	var dest := "world" if level_name == "castle" else "castle"
	var lay: Dictionary = Game.world_layout if dest == "world" else Game.castle_layout
	level.teardown()
	# arrive a few metres out from the gate, facing away from it, so the camera is not inside it
	var gate := Vector3(lay.portal[0], lay.portal[1], lay.portal[2])
	var arrive := Vector3(lay.portal_arrive[0], lay.portal_arrive[1], lay.portal_arrive[2])
	var out := Vector3(arrive.x - gate.x, 0, arrive.z - gate.z).normalized()
	var spot := gate + out * C.PORTAL_ARRIVE_DISTANCE
	rec.scene = dest
	rec.pos = [spot.x, arrive.y + 0.3, spot.z]
	rec.yaw = atan2(-out.x, -out.z)
	Game.state.log_event("travel", "The Demon Lord passes through the gate to %s." % ("Emberfold Vale" if dest == "world" else "the castle"))
	Game.save_now()
	_sync_scene(false, false)
	hud.notify("Arrived: %s" % ("Emberfold Vale" if dest == "world" else "The Demon Lord's Castle"), "world")


# ------------------------------------------------------------------ watching (spectate)
func _watch(id: String) -> void:
	var rec: Dictionary = Game.state.get_entity(id)
	if rec.is_empty() or not rec.alive:
		return
	watching_id = id
	_sync_scene()


func _stop_watching() -> void:
	watching_id = ""
	_sync_scene()


func _update_watch_bar() -> void:
	if watching_id == "":
		hud.show_watch("", false)
		return
	var rec: Dictionary = Game.state.get_entity(watching_id)
	var status := "HP %d / %d" % [rec.hp, rec.max_hp] if rec.alive else "fallen"
	hud.show_watch("Watching %s  Lv %d  -  %s" % [rec.name, rec.level, status], Game.can_possess(watching_id).ok)


# ------------------------------------------------------------------ panels
func _open_observation() -> void:
	_close_panels()
	obs_panel.refresh()
	obs_panel.visible = true
	_set_gameplay_input(false)


func _open_menu() -> void:
	obs_panel.visible = false
	menu_panel.refresh()
	menu_panel.visible = true
	_set_gameplay_input(false)


func _close_panels() -> void:
	obs_panel.visible = false
	menu_panel.visible = false
	_set_gameplay_input(true)


func _set_gameplay_input(on: bool) -> void:
	touch.reset_touches()
	if controller.actor and is_instance_valid(controller.actor):
		controller.actor.set_move(Vector3.ZERO, false)
	var can: bool = on and watching_id == "" and _death_t <= 0.0 and controller.actor != null
	controller.enabled = can
	touch.visible = can


func _on_state_replaced() -> void:
	watching_id = ""
	_death_t = 0.0
	_close_panels()
	rig.set_mode(clampi(Game.state.camera_mode, 0, 2))
	touch.set_cam_label(CAM_SHORT[rig.mode])
	_sync_scene(true, false)


func _show_offline_report() -> void:
	var rep: Dictionary = Game.offline_report
	if rep.is_empty():
		return
	var mins := int(float(rep.get("away", 0.0)) / 60.0)
	var simulated := int(float(rep.get("simulated", 0.0)) / 60.0)
	hud.notify("You were away %d min. The world lived on (%d min simulated)." % [mins, simulated], "world")
	for line in rep.get("lines", []):
		hud.notify(str(line), "world")
	Game.offline_report = {}


# ------------------------------------------------------------------ input
func _on_touch_action(a: String) -> void:
	match a:
		"camera":
			_cycle_camera()
		"release":
			_release()
		_:
			controller._do(a)


func _cycle_camera() -> void:
	var m: int = rig.cycle_mode()
	Game.state.camera_mode = m
	touch.set_cam_label(CAM_SHORT[m])
	hud.notify("View: " + rig.MODE_NAMES[m], "info")


func _unhandled_input(event: InputEvent) -> void:
	if not (event is InputEventKey and event.pressed and not event.echo):
		return
	match event.keycode:
		KEY_ESCAPE:
			if obs_panel.visible or menu_panel.visible:
				_close_panels()
			else:
				_open_menu()
		KEY_C:
			if controller.enabled:
				_cycle_camera()
		KEY_R:
			if controller.enabled:
				_release()


func _process(delta: float) -> void:
	if _death_t > 0.0:
		_death_t -= delta
		if _death_t <= 0.0:
			_sync_scene()
	if watching_id != "":
		var look: Vector2 = touch.consume_look()
		rig.look(look.x * C.CAM_LOOK_SENS_TOUCH, look.y * C.CAM_LOOK_SENS_TOUCH)
		_update_watch_bar()
	_update_hud()


func _update_hud() -> void:
	hud.set_souls(Game.state.souls)
	hud.set_mode_name(rig.MODE_NAMES[rig.mode])
	var id: String = watching_id if watching_id != "" else Game.state.controlled_id
	var rec: Dictionary = Game.state.get_entity(id)
	if rec.is_empty():
		return
	if rec.kind == "demon_lord":
		var where := "The Castle" if rec.scene == "castle" else "Emberfold Vale"
		hud.set_identity("The Demon Lord", "Ruler of the Living World  -  " + where, 0, 1, false)
	else:
		var body = level.bodies.get(id) if level else null
		var hp: int = body.hp if body and is_instance_valid(body) else int(rec.hp)
		var prefix := "Watching" if watching_id != "" else "Possessing"
		hud.set_identity(rec.name, "%s  -  %s  Lv %d  -  XP %d / %d" % [prefix, rec.cls, rec.level, rec.xp, rec.level * C.XP_PER_LEVEL],
			hp, int(rec.max_hp), true)
