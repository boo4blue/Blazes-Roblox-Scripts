## Dark-fantasy UI theme built in code (no external assets needed).
extends RefCounted

const BG := Color(0.07, 0.045, 0.1, 0.9)
const BG_LIGHT := Color(0.16, 0.1, 0.2, 0.95)
const GOLD := Color(0.86, 0.66, 0.3)
const TEXT := Color(0.95, 0.9, 0.85)
const MUTED := Color(0.68, 0.62, 0.7)
const DANGER := Color(1.0, 0.35, 0.3)
const PURPLE := Color(0.72, 0.45, 1.0)
const GREEN := Color(0.5, 0.9, 0.5)


static func box(bg: Color, border: Color, radius := 10, border_w := 2, pad := 10) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(border_w)
	s.set_corner_radius_all(radius)
	s.content_margin_left = pad + 4
	s.content_margin_right = pad + 4
	s.content_margin_top = pad
	s.content_margin_bottom = pad
	s.shadow_color = Color(0, 0, 0, 0.35)
	s.shadow_size = 4
	return s


static func make() -> Theme:
	var t := Theme.new()
	t.default_font_size = 22
	t.set_color("font_color", "Label", TEXT)
	t.set_color("font_outline_color", "Label", Color(0, 0, 0, 0.8))
	t.set_constant("outline_size", "Label", 4)
	t.set_stylebox("panel", "PanelContainer", box(BG, GOLD, 12, 2, 14))
	t.set_stylebox("panel", "Panel", box(BG, GOLD, 12, 2, 14))
	t.set_stylebox("normal", "Button", box(BG_LIGHT, GOLD.darkened(0.3), 8, 2, 8))
	t.set_stylebox("hover", "Button", box(BG_LIGHT.lightened(0.1), GOLD, 8, 2, 8))
	t.set_stylebox("pressed", "Button", box(Color(0.3, 0.15, 0.35), GOLD, 8, 2, 8))
	t.set_stylebox("disabled", "Button", box(Color(0.1, 0.08, 0.12, 0.8), Color(0.3, 0.28, 0.3), 8, 2, 8))
	t.set_stylebox("focus", "Button", StyleBoxEmpty.new())
	t.set_color("font_color", "Button", TEXT)
	t.set_color("font_disabled_color", "Button", Color(0.5, 0.47, 0.5))
	t.set_font_size("font_size", "Button", 22)
	var bar_bg := box(Color(0.05, 0.02, 0.04, 0.9), Color(0.3, 0.2, 0.25), 6, 1, 0)
	var bar_fg := box(Color(0.75, 0.12, 0.15), Color(0, 0, 0, 0), 6, 0, 0)
	t.set_stylebox("background", "ProgressBar", bar_bg)
	t.set_stylebox("fill", "ProgressBar", bar_fg)
	t.set_color("font_color", "ProgressBar", TEXT)
	t.set_stylebox("panel", "ScrollContainer", StyleBoxEmpty.new())
	var v_grab := box(GOLD.darkened(0.3), Color(0, 0, 0, 0), 6, 0, 4)
	t.set_stylebox("grabber", "VScrollBar", v_grab)
	t.set_stylebox("grabber_highlight", "VScrollBar", v_grab)
	t.set_stylebox("scroll", "VScrollBar", box(Color(0, 0, 0, 0.3), Color(0, 0, 0, 0), 6, 0, 4))
	return t


static func label(text: String, size := 22, color := TEXT) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l
