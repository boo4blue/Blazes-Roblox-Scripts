## Always-on HUD: who you are, HP with numbers, souls, camera mode, notifications, banners.
extends Control

const UI = preload("res://scripts/ui/ui_theme.gd")
const C = preload("res://scripts/core/config.gd")

signal menu_pressed
signal stop_watching
signal possess_watched

var name_label: Label
var sub_label: Label
var hp_bar: ProgressBar
var hp_text: Label
var souls_label: Label
var mode_label: Label
var notes: VBoxContainer
var banner: PanelContainer
var banner_title: Label
var banner_body: Label
var watch_bar: PanelContainer
var watch_label: Label
var watch_possess: Button
var _banner_t := 0.0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	# --- identity card (top-left)
	var card := PanelContainer.new()
	card.position = Vector2(16, 14)
	card.custom_minimum_size = Vector2(380, 0)
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(card)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 4)
	card.add_child(v)
	name_label = UI.label("The Demon Lord", 26, UI.GOLD)
	sub_label = UI.label("Ruler of the Living World", 18, UI.MUTED)
	v.add_child(name_label)
	v.add_child(sub_label)
	var hp_row := Control.new()
	hp_row.custom_minimum_size = Vector2(350, 26)
	v.add_child(hp_row)
	hp_bar = ProgressBar.new()
	hp_bar.show_percentage = false
	hp_bar.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hp_row.add_child(hp_bar)
	hp_text = UI.label("", 18)
	hp_text.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hp_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hp_text.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	hp_row.add_child(hp_text)
	# --- resources (top-right)
	var res := PanelContainer.new()
	_pin(res, Vector4(1, 0, 1, 0), Vector4(-16, 14, -16, 14))
	res.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	res.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(res)
	var rv := VBoxContainer.new()
	res.add_child(rv)
	souls_label = UI.label("Souls: 0", 24, UI.PURPLE)
	souls_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	mode_label = UI.label("View: Third person", 16, UI.MUTED)
	mode_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	rv.add_child(souls_label)
	rv.add_child(mode_label)
	var menu := Button.new()
	menu.text = "MENU"
	menu.custom_minimum_size = Vector2(120, 48)
	_pin(menu, Vector4(1, 0, 1, 0), Vector4(-136, 112, -16, 160))
	menu.pressed.connect(func(): menu_pressed.emit())
	add_child(menu)
	# --- notifications (top-centre)
	notes = VBoxContainer.new()
	_pin(notes, Vector4(0.5, 0, 0.5, 0), Vector4(-330, 16, 330, 16))
	notes.mouse_filter = Control.MOUSE_FILTER_IGNORE
	notes.add_theme_constant_override("separation", 6)
	add_child(notes)
	# --- banner (centre)
	banner = PanelContainer.new()
	_pin(banner, Vector4(0.5, 0.5, 0.5, 0.5), Vector4(-310, -150, 310, -150))
	banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	banner.visible = false
	add_child(banner)
	var bv := VBoxContainer.new()
	banner.add_child(bv)
	banner_title = UI.label("", 40, UI.DANGER)
	banner_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	banner_body = UI.label("", 24)
	banner_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	banner_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	bv.add_child(banner_title)
	bv.add_child(banner_body)
	# --- spectating bar (bottom-centre)
	watch_bar = PanelContainer.new()
	_pin(watch_bar, Vector4(0.5, 1, 0.5, 1), Vector4(-320, -40, 320, -40))
	watch_bar.grow_vertical = Control.GROW_DIRECTION_BEGIN
	watch_bar.visible = false
	add_child(watch_bar)
	var wh := HBoxContainer.new()
	wh.add_theme_constant_override("separation", 14)
	watch_bar.add_child(wh)
	watch_label = UI.label("", 22)
	watch_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	wh.add_child(watch_label)
	watch_possess = Button.new()
	watch_possess.text = "Possess"
	watch_possess.custom_minimum_size = Vector2(130, 50)
	watch_possess.pressed.connect(func(): possess_watched.emit())
	wh.add_child(watch_possess)
	var stop := Button.new()
	stop.text = "Stop"
	stop.custom_minimum_size = Vector2(100, 50)
	stop.pressed.connect(func(): stop_watching.emit())
	wh.add_child(stop)


## Anchor a control: anchors = (left, top, right, bottom), offsets likewise, in pixels.
func _pin(c: Control, anchors: Vector4, offsets: Vector4) -> void:
	c.anchor_left = anchors.x
	c.anchor_top = anchors.y
	c.anchor_right = anchors.z
	c.anchor_bottom = anchors.w
	c.offset_left = offsets.x
	c.offset_top = offsets.y
	c.offset_right = offsets.z
	c.offset_bottom = offsets.w


func set_identity(title: String, subtitle: String, hp: int, max_hp: int, show_hp: bool) -> void:
	name_label.text = title
	sub_label.text = subtitle
	hp_bar.get_parent().visible = show_hp
	hp_bar.max_value = max(1, max_hp)
	hp_bar.value = hp
	hp_text.text = "HP  %d / %d" % [hp, max_hp]


func set_souls(souls: int) -> void:
	souls_label.text = "Souls: %d" % souls


func set_mode_name(n: String) -> void:
	mode_label.text = "View: " + n


func show_watch(text: String, can_possess: bool) -> void:
	watch_bar.visible = text != ""
	watch_label.text = text
	watch_possess.disabled = not can_possess


func notify(text: String, kind: String = "info") -> void:
	var p := PanelContainer.new()
	var col: Color = {"danger": UI.DANGER, "reward": UI.GOLD, "world": UI.GREEN}.get(kind, UI.PURPLE)
	p.add_theme_stylebox_override("panel", UI.box(Color(0.06, 0.03, 0.08, 0.88), col, 8, 2, 6))
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var l := UI.label(text, 20, UI.TEXT)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	p.add_child(l)
	notes.add_child(p)
	while notes.get_child_count() > 4:
		notes.get_child(0).free()
	var tw := p.create_tween()
	tw.tween_interval(C.NOTIFY_SECONDS)
	tw.tween_property(p, "modulate:a", 0.0, 0.6)
	tw.tween_callback(p.queue_free)


func show_banner(title: String, body: String, color: Color, seconds: float) -> void:
	banner_title.text = title
	banner_title.add_theme_color_override("font_color", color)
	banner_body.text = body
	banner.visible = true
	banner.modulate.a = 1.0
	_banner_t = seconds


func _process(delta: float) -> void:
	if _banner_t > 0.0:
		_banner_t -= delta
		if _banner_t <= 0.6:
			banner.modulate.a = maxf(0.0, _banner_t / 0.6)
		if _banner_t <= 0.0:
			banner.visible = false
