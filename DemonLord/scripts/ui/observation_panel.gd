## Adventurer Observation Chamber: find, inspect, follow and choose who to possess.
extends Control

const UI = preload("res://scripts/ui/ui_theme.gd")

signal possess(id: String)
signal watch(id: String)
signal closed

var list: VBoxContainer
var detail: Label
var _selected := ""


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.55)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(dim)
	var panel := PanelContainer.new()
	panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	panel.offset_left = 70
	panel.offset_right = -70
	panel.offset_top = 40
	panel.offset_bottom = -40
	add_child(panel)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	panel.add_child(v)
	var head := HBoxContainer.new()
	v.add_child(head)
	var title := UI.label("Adventurer Observation Chamber", 30, UI.GOLD)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title)
	var close := Button.new()
	close.text = "Close"
	close.custom_minimum_size = Vector2(120, 50)
	close.pressed.connect(func(): closed.emit())
	head.add_child(close)
	v.add_child(UI.label("Choose a soul to watch or inhabit. A possessed adventurer keeps living when you leave — until death severs the link forever.", 17, UI.MUTED))
	var body := HBoxContainer.new()
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 14)
	v.add_child(body)
	var scroll := ScrollContainer.new()
	scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.size_flags_stretch_ratio = 1.6
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	body.add_child(scroll)
	list = VBoxContainer.new()
	list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list.add_theme_constant_override("separation", 8)
	scroll.add_child(list)
	var dpanel := PanelContainer.new()
	dpanel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	dpanel.add_theme_stylebox_override("panel", UI.box(Color(0.1, 0.06, 0.13, 0.95), UI.GOLD.darkened(0.4), 8, 1, 10))
	body.add_child(dpanel)
	var dscroll := ScrollContainer.new()
	dscroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	dpanel.add_child(dscroll)
	detail = UI.label("Select an adventurer to read their history.", 18, UI.TEXT)
	detail.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	detail.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	detail.custom_minimum_size = Vector2(360, 0)
	dscroll.add_child(detail)


func refresh() -> void:
	for ch in list.get_children():
		ch.queue_free()
	var st = Game.state
	for rec in st.adventurers():
		list.add_child(_row(rec))
	if _selected != "":
		_show_detail(_selected)


func _row(rec: Dictionary) -> Control:
	var p := PanelContainer.new()
	var link: String = Game.state.link_state(rec.id)
	var border := UI.GOLD.darkened(0.45)
	if link == "linked":
		border = UI.PURPLE
	elif not rec.alive:
		border = Color(0.35, 0.3, 0.3)
	p.add_theme_stylebox_override("panel", UI.box(Color(0.12, 0.07, 0.15, 0.95), border, 8, 2, 8))
	var h := HBoxContainer.new()
	h.add_theme_constant_override("separation", 10)
	p.add_child(h)
	var info := VBoxContainer.new()
	info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	h.add_child(info)
	var name_col := UI.TEXT if rec.alive else Color(0.55, 0.5, 0.5)
	info.add_child(UI.label("%s  -  %s  Lv %d" % [rec.name, rec.cls, rec.level], 22, name_col))
	var status := "Alive" if rec.alive else "Dead"
	var link_txt: String = {"linked": "Linked to you", "severed": "Link severed forever", "none": "No link"}[link]
	var act: String = rec.get("activity", "?")
	var act_txt: String = {"wander": "strolling the village", "work": "chopping wood", "rest": "resting at home",
		"hunt": "hunting goblins", "dead": "-"}.get(act, act)
	info.add_child(UI.label("HP %d / %d   |   %s   |   %s" % [rec.hp, rec.max_hp, status, link_txt], 17,
		UI.PURPLE if link == "linked" else (UI.DANGER if link == "severed" else UI.MUTED)))
	info.add_child(UI.label("Activity: %s   |   Goblins slain: %d   |   XP %d / %d" % [act_txt, rec.kills, rec.xp, rec.level * 100], 16, UI.MUTED))
	var btns := VBoxContainer.new()
	h.add_child(btns)
	var check := Game.can_possess(rec.id)
	var pb := Button.new()
	pb.text = "Possess" if link != "linked" else "Return to"
	pb.custom_minimum_size = Vector2(150, 44)
	pb.disabled = not check.ok
	pb.tooltip_text = check.reason
	pb.pressed.connect(func(): possess.emit(rec.id))
	btns.add_child(pb)
	var row2 := HBoxContainer.new()
	btns.add_child(row2)
	var wb := Button.new()
	wb.text = "Watch"
	wb.custom_minimum_size = Vector2(72, 40)
	wb.add_theme_font_size_override("font_size", 17)
	wb.disabled = not rec.alive
	wb.pressed.connect(func(): watch.emit(rec.id))
	row2.add_child(wb)
	var ib := Button.new()
	ib.text = "Info"
	ib.custom_minimum_size = Vector2(72, 40)
	ib.add_theme_font_size_override("font_size", 17)
	ib.pressed.connect(func(): _show_detail(rec.id))
	row2.add_child(ib)
	if not check.ok and not rec.alive:
		info.add_child(UI.label(check.reason, 15, UI.DANGER))
	return p


func _show_detail(id: String) -> void:
	_selected = id
	var rec: Dictionary = Game.state.get_entity(id)
	var lines: Array = ["%s the %s" % [rec.name, rec.cls], "Level %d   Kills %d" % [rec.level, rec.kills], ""]
	if Game.state.rewards.has(id):
		var r: Dictionary = Game.state.rewards[id]
		lines.append("Death reward claimed: %s [%s]" % [r.name, r.tier_name])
		lines.append("")
	lines.append("Life story:")
	var hist: Array = rec.history.duplicate()
	hist.reverse()
	for h in hist:
		lines.append("-  " + h.text)
	detail.text = "\n".join(lines)
