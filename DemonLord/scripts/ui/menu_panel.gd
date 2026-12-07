## Pause menu: save / load / new world, treasury (souls, items, skills, titles), world history.
extends Control

const UI = preload("res://scripts/ui/ui_theme.gd")

signal closed

var treasury: Label
var history: Label
var confirm_reset: Button


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.6)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(dim)
	var panel := PanelContainer.new()
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panel.offset_left = 90
	panel.offset_right = -90
	panel.offset_top = 40
	panel.offset_bottom = -40
	add_child(panel)
	var root := HBoxContainer.new()
	root.add_theme_constant_override("separation", 18)
	panel.add_child(root)
	# left column: actions
	var left := VBoxContainer.new()
	left.custom_minimum_size = Vector2(250, 0)
	left.add_theme_constant_override("separation", 10)
	root.add_child(left)
	left.add_child(UI.label("Demon Lord", 30, UI.GOLD))
	for spec in [["Resume", "_on_close"], ["Save World", "_on_save"], ["Load Last Save", "_on_load"]]:
		var b := Button.new()
		b.text = spec[0]
		b.custom_minimum_size = Vector2(240, 54)
		b.pressed.connect(Callable(self, spec[1]))
		left.add_child(b)
	confirm_reset = Button.new()
	confirm_reset.text = "New World..."
	confirm_reset.custom_minimum_size = Vector2(240, 54)
	confirm_reset.pressed.connect(_on_reset)
	left.add_child(confirm_reset)
	var help := UI.label("Controls\nLeft thumb: move (push far to run)\nRight thumb: look\nCAM: first / third / top-down\nInteract button appears near doors, portals, the orb and adventurers.\n\nDesktop: WASD, Shift run, right-drag look, F attack, Space jump, E interact, C camera, R release, Esc menu.", 15, UI.MUTED)
	help.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	help.custom_minimum_size = Vector2(240, 0)
	left.add_child(help)
	# middle: treasury
	var mid := VBoxContainer.new()
	mid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	root.add_child(mid)
	mid.add_child(UI.label("Treasury", 26, UI.GOLD))
	var ms := ScrollContainer.new()
	ms.size_flags_vertical = Control.SIZE_EXPAND_FILL
	ms.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	mid.add_child(ms)
	treasury = UI.label("", 18)
	treasury.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	treasury.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ms.add_child(treasury)
	# right: history
	var right := VBoxContainer.new()
	right.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	right.size_flags_stretch_ratio = 1.3
	root.add_child(right)
	right.add_child(UI.label("World History", 26, UI.GOLD))
	var rs := ScrollContainer.new()
	rs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	rs.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	right.add_child(rs)
	history = UI.label("", 16, UI.TEXT)
	history.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	history.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	rs.add_child(history)


func refresh() -> void:
	confirm_reset.text = "New World..."
	var st = Game.state
	var t: Array = ["Souls: %d" % st.souls, "Gold: %d" % st.gold, ""]
	t.append("Items (%d):" % st.inventory.size())
	if st.inventory.is_empty():
		t.append("   none yet")
	for it in st.inventory:
		t.append("   %s  [tier %d]  - from %s" % [it.name, it.tier, it.source])
	t.append("")
	t.append("Skills: " + (", ".join(st.skills) if not st.skills.is_empty() else "none"))
	t.append("Titles: " + (", ".join(st.titles) if not st.titles.is_empty() else "none"))
	t.append("")
	t.append("Possession links: %d active, %d severed" % [st.links.size(), st.ended.size()])
	t.append("")
	t.append("Death rewards use a PROTOTYPE pool (final pool not designed yet).")
	treasury.text = "\n".join(t)
	var lines: Array = []
	var evs: Array = st.events.duplicate()
	evs.reverse()
	for e in evs.slice(0, 40):
		var m := int(e.t / 60.0)
		lines.append("[%dh %02dm]  %s" % [m / 60, m % 60, e.text])
	history.text = "\n".join(lines)


func _on_close() -> void:
	closed.emit()


func _on_save() -> void:
	Game.save_now()
	Game.notify.emit("World saved.", "info")


func _on_load() -> void:
	closed.emit()
	Game.load_now()


func _on_reset() -> void:
	if confirm_reset.text != "Tap again to confirm":
		confirm_reset.text = "Tap again to confirm"
		return
	closed.emit()
	Game.reset_world()
