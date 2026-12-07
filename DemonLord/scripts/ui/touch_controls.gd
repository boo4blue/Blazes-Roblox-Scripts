## Multi-touch gameplay controls: floating joystick (left), camera drag (right), action buttons.
## Buttons are hit-tested from raw touches so they work while another finger holds the joystick.
## On desktop the same buttons respond to the mouse.
extends Control

const UI = preload("res://scripts/ui/ui_theme.gd")

signal action(name: String)

const JOY_RADIUS := 95.0

var _joy_index := -1
var _joy_origin := Vector2.ZERO
var _joy_pos := Vector2.ZERO
var _look_index := -1
var _look_last := Vector2.ZERO
var _look_accum := Vector2.ZERO
var _buttons: Array = []  # [{name, center, radius, label, visible, wide}]
var _pressed: Dictionary = {}  # touch index -> button name
var _touch := false
var interact_label := ""
var release_visible := false
var cam_label := "3rd"


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_touch = DisplayServer.is_touchscreen_available()


func _layout() -> void:
	var s := size
	_buttons = [
		{"name": "attack", "center": Vector2(s.x - 125, s.y - 130), "radius": 72.0, "label": "ATTACK"},
		{"name": "jump", "center": Vector2(s.x - 275, s.y - 85), "radius": 52.0, "label": "JUMP"},
		{"name": "camera", "center": Vector2(s.x - 85, s.y - 290), "radius": 46.0, "label": cam_label},
		{"name": "interact", "center": Vector2(s.x - 330, s.y - 235), "radius": 52.0, "label": interact_label, "wide": true,
			"hidden": interact_label == ""},
		{"name": "release", "center": Vector2(s.x - 330, s.y - 345), "radius": 44.0, "label": "RELEASE", "wide": true,
			"hidden": not release_visible},
	]


func move_vector() -> Vector2:
	if _joy_index == -1:
		return Vector2.ZERO
	var v := (_joy_pos - _joy_origin) / JOY_RADIUS
	return v.limit_length(1.0)


func consume_look() -> Vector2:
	var v := _look_accum
	_look_accum = Vector2.ZERO
	return v


func reset_touches() -> void:
	_joy_index = -1
	_look_index = -1
	_pressed.clear()
	queue_redraw()


func _hit_button(p: Vector2) -> String:
	_layout()
	for b in _buttons:
		if b.get("hidden", false):
			continue
		if b.get("wide", false):
			var r := _wide_rect(b)
			if r.has_point(p):
				return b.name
		elif p.distance_to(b.center) <= b.radius:
			return b.name
	return ""


func _wide_rect(b: Dictionary) -> Rect2:
	var w := maxf(150.0, 16.0 * b.label.length() + 40.0)
	return Rect2(b.center - Vector2(w / 2.0, b.radius * 0.7), Vector2(w, b.radius * 1.4))


func _input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventScreenTouch:
		_handle_press(event.index, event.position, event.pressed)
	elif event is InputEventScreenDrag:
		_handle_drag(event.index, event.position, event.relative)
	elif not _touch and event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		# desktop: buttons only (movement on keyboard)
		if event.pressed:
			var b := _hit_button(event.position)
			if b != "":
				_press_button(-100, b)
				get_viewport().set_input_as_handled()
		elif _pressed.has(-100):
			_pressed.erase(-100)
			queue_redraw()


func _handle_press(idx: int, pos: Vector2, pressed: bool) -> void:
	if pressed:
		var b := _hit_button(pos)
		if b != "":
			_press_button(idx, b)
		elif pos.x < size.x * 0.42 and pos.y > size.y * 0.3 and _joy_index == -1:
			_joy_index = idx
			_joy_origin = pos
			_joy_pos = pos
		elif pos.x >= size.x * 0.35 and _look_index == -1 and pos.y > 90:
			_look_index = idx
			_look_last = pos
	else:
		if idx == _joy_index:
			_joy_index = -1
		if idx == _look_index:
			_look_index = -1
		_pressed.erase(idx)
	queue_redraw()


func _press_button(idx: int, b: String) -> void:
	_pressed[idx] = b
	action.emit(b)
	queue_redraw()


func _handle_drag(idx: int, pos: Vector2, _rel: Vector2) -> void:
	if idx == _joy_index:
		_joy_pos = pos
		queue_redraw()
	elif idx == _look_index:
		_look_accum += pos - _look_last
		_look_last = pos


func _draw() -> void:
	_layout()
	# joystick
	if _joy_index != -1:
		draw_circle(_joy_origin, JOY_RADIUS, Color(0.08, 0.04, 0.12, 0.45))
		draw_arc(_joy_origin, JOY_RADIUS, 0, TAU, 48, Color(UI.GOLD, 0.7), 3.0, true)
		var knob := _joy_origin + (move_vector() * JOY_RADIUS)
		draw_circle(knob, 40, Color(UI.GOLD, 0.55))
	else:
		var hint := Vector2(150, size.y - 150)
		draw_arc(hint, JOY_RADIUS, 0, TAU, 48, Color(1, 1, 1, 0.18), 2.0, true)
		draw_circle(hint, 34, Color(1, 1, 1, 0.12))
		draw_string(get_theme_default_font(), hint + Vector2(-38, JOY_RADIUS + 30), "MOVE", HORIZONTAL_ALIGNMENT_CENTER, 76, 18, Color(1, 1, 1, 0.35))
	var font := get_theme_default_font()
	for b in _buttons:
		if b.get("hidden", false):
			continue
		var down := _pressed.values().has(b.name)
		var fill := Color(0.3, 0.12, 0.35, 0.85) if down else Color(0.08, 0.04, 0.12, 0.62)
		if b.get("wide", false):
			var r := _wide_rect(b)
			var sb := UI.box(fill, Color(UI.GOLD, 0.9), int(r.size.y / 2), 3, 0)
			draw_style_box(sb, r)
			draw_string(font, Vector2(r.position.x, r.get_center().y + 8), b.label, HORIZONTAL_ALIGNMENT_CENTER, r.size.x, 22, UI.TEXT)
		else:
			draw_circle(b.center, b.radius, fill)
			draw_arc(b.center, b.radius, 0, TAU, 48, Color(UI.GOLD, 0.9), 3.0, true)
			var fs := 24 if b.radius > 60 else 18
			draw_string(font, b.center + Vector2(-b.radius, fs * 0.35), b.label, HORIZONTAL_ALIGNMENT_CENTER, b.radius * 2, fs, UI.TEXT)


func set_interact(text: String) -> void:
	interact_label = text
	queue_redraw()


func set_release(v: bool) -> void:
	release_visible = v
	queue_redraw()


func set_cam_label(t: String) -> void:
	cam_label = t
	queue_redraw()
