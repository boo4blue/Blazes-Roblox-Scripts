## Visual check: drives the real game through the first-playable loop and saves screenshots.
## Run (needs a display, e.g. xvfb-run):
##   godot --path . -s res://tests/visual_tour.gd -- <output_dir>
## WARNING: resets the local save (user://save.json).
extends SceneTree

var out_dir := "user://tour"
var main: Node
var step := 0


func _init() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() > 0:
		out_dir = args[0]
	DirAccess.make_dir_recursive_absolute(out_dir)
	_run.call_deferred()


func _wait(frames: int) -> void:
	for i in frames:
		await process_frame


func _shot(name: String) -> void:
	await process_frame
	var img := root.get_texture().get_image()
	step += 1
	var path := "%s/%02d_%s.png" % [out_dir, step, name]
	img.save_png(path)
	print("shot ", path)


func _game():
	return root.get_node("Game")


func _run() -> void:
	var game = _game()
	game.reset_world()
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await _wait(90)
	await _shot("castle_third")
	main._cycle_camera()  # -> top-down
	await _wait(20)
	await _shot("castle_top")
	main._cycle_camera()  # -> first person
	await _wait(20)
	await _shot("castle_first")
	main._cycle_camera()  # -> third
	# walk the Demon Lord to the observation orb
	var dl = main.controller.actor
	var o: Array = game.castle_layout.orb
	var orb_pos := Vector3(o[0], o[1], o[2])
	dl.global_position = orb_pos + Vector3(0, 0.3, 2.0)
	main.rig.yaw = 0.0
	await _wait(40)
	print("orb prompt: '", main.touch.interact_label, "' dl at ", dl.global_position)
	await _shot("castle_orb_prompt")
	# door
	var door = main.level.door
	dl.global_position = door.global_position + Vector3(1.4, 0.3, -1.6)
	main.rig.yaw = PI
	await _wait(30)
	print("door prompt: '", main.touch.interact_label, "' dl at ", dl.global_position, " door at ", door.global_position)
	await _shot("castle_door_prompt")
	door.interact(dl)
	await _wait(60)
	print("door open in state: ", game.state.doors)
	await _shot("castle_door_open")
	main._open_observation()
	await _wait(10)
	await _shot("observation_panel")
	var ids: Array = game.state.adventurers().map(func(e): return e.id)
	main.obs_panel.possess.emit(ids[0])
	await _wait(120)
	await _shot("world_possessed_third")
	main._cycle_camera()
	await _wait(20)
	await _shot("world_possessed_top")
	main._cycle_camera()
	await _wait(20)
	await _shot("world_possessed_first")
	main._cycle_camera()
	main._release()
	await _wait(60)
	await _shot("released_back_in_castle")
	main._possess(ids[0])
	await _wait(60)
	await _shot("repossessed")
	var body = main.controller.actor
	body.take_damage(99999, null, "test: struck down")
	await _wait(3)
	await _shot("death_reward_banner")
	await _wait(240)
	await _shot("after_death_back_to_lord")
	main._open_observation()
	await _wait(10)
	await _shot("observation_after_death")
	main._close_panels()
	main._open_menu()
	await _wait(10)
	await _shot("menu_treasury")
	main._close_panels()
	# travel through the portal as the Demon Lord
	main._on_travel(main.controller.actor)
	await _wait(120)
	await _shot("world_demon_lord")
	main._watch(ids[2])
	await _wait(60)
	await _shot("watching")
	main._stop_watching()
	await _wait(30)
	# save -> reload consistency
	game.save_now()
	game.load_now()
	await _wait(60)
	await _shot("after_reload")
	var st = game.state
	print("RELOAD CHECK dead=", not st.get_entity(ids[0]).alive, " severed=", st.link_state(ids[0]),
		" can_possess=", game.can_possess(ids[0]).ok, " rewards=", st.rewards.size(), " scene=", st.get_entity("demon_lord").scene)
	quit()
