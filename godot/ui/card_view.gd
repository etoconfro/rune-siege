## Карта в руке: обложка, цена в кристалле, название. Тусклая, пока не хватает маны:
## тёмная шторка сверху показывает, сколько маны ещё ждать.
class_name CardView
extends Control

signal pressed_card(view: CardView)

const ART := "res://assets/cards/%s.webp"

var index := -1
var card: Dictionary = {}
var locked := false
var _frame := Panel.new()
var _art := TextureRect.new()
var _shade := ColorRect.new()
var _cost := Label.new()
var _name: Label
var _gem := Panel.new()
var _selected := false
static var _textures := {}


func _init(small := false) -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	var frame_style := StyleBoxFlat.new()
	frame_style.bg_color = Color("#2a2236")
	frame_style.border_color = Color("#e9c46a")
	frame_style.set_border_width_all(4 if not small else 3)
	frame_style.set_corner_radius_all(14 if not small else 10)
	frame_style.shadow_color = Color(0, 0, 0, 0.45)
	frame_style.shadow_size = 6
	_frame.add_theme_stylebox_override("panel", frame_style)
	_frame.set_anchors_preset(Control.PRESET_FULL_RECT)
	_frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_frame)
	_art.set_anchors_preset(Control.PRESET_FULL_RECT)
	var m := 5 if not small else 4
	_art.offset_left = m
	_art.offset_top = m
	_art.offset_right = -m
	_art.offset_bottom = -m
	_art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_art)
	_shade.color = Color(0.05, 0.04, 0.1, 0.62)
	_shade.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_shade)
	if not small:
		var name_bg := ColorRect.new()
		name_bg.color = Color(0.08, 0.06, 0.12, 0.72)
		name_bg.anchor_left = 0
		name_bg.anchor_right = 1
		name_bg.anchor_top = 1
		name_bg.anchor_bottom = 1
		name_bg.offset_left = 5
		name_bg.offset_right = -5
		name_bg.offset_top = -34
		name_bg.offset_bottom = -5
		name_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(name_bg)
		_name = Label.new()
		_name.set_anchors_preset(Control.PRESET_FULL_RECT)
		_name.offset_top = -34
		_name.anchor_top = 1
		_name.offset_bottom = -6
		_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		_name.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		_name.add_theme_font_size_override("font_size", 15)
		_name.add_theme_color_override("font_color", Color("#fff6dc"))
		_name.autowrap_mode = TextServer.AUTOWRAP_OFF
		_name.clip_text = true
		_name.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(_name)
	var gem_style := StyleBoxFlat.new()
	gem_style.bg_color = Color("#b04ee0")
	gem_style.border_color = Color("#f3d7ff")
	gem_style.set_border_width_all(3)
	gem_style.set_corner_radius_all(40)
	_gem.add_theme_stylebox_override("panel", gem_style)
	var g := 46 if not small else 32
	_gem.position = Vector2(-8, -8)
	_gem.size = Vector2(g, g)
	_gem.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_gem)
	_cost.set_anchors_preset(Control.PRESET_FULL_RECT)
	_cost.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_cost.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_cost.add_theme_font_size_override("font_size", 28 if not small else 20)
	_cost.add_theme_color_override("font_color", Color.WHITE)
	_cost.add_theme_color_override("font_outline_color", Color("#3a1050"))
	_cost.add_theme_constant_override("outline_size", 8)
	_cost.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_gem.add_child(_cost)
	pivot_offset = size / 2
	resized.connect(func(): pivot_offset = size / 2)


func show_card(c: Dictionary) -> void:
	if c.get("id") == card.get("id"):
		return
	card = c
	var id: String = c["id"]
	if not _textures.has(id):
		_textures[id] = load(ART % id)
	_art.texture = _textures[id]
	_cost.text = str(int(c["cost"]))
	if _name:
		_name.text = c["name"]
	# Новая карта в руке выезжает снизу.
	if is_inside_tree():
		scale = Vector2(0.7, 0.7)
		create_tween().tween_property(self, "scale", Vector2.ONE, 0.18).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


## need — доля маны, которой ещё не хватает (0 — карта готова).
func set_need(need: float) -> void:
	var was := locked
	locked = need > 0.0
	_shade.visible = locked
	_shade.position = Vector2.ZERO
	_shade.size = Vector2(size.x, size.y * need)
	modulate = Color(0.78, 0.78, 0.85) if locked else Color.WHITE
	if was and not locked and not _selected:
		# Карта стала доступна: короткий «прыжок».
		var t := create_tween()
		t.tween_property(self, "scale", Vector2(1.08, 1.08), 0.08)
		t.tween_property(self, "scale", Vector2.ONE, 0.12)


func set_selected(on: bool) -> void:
	if on == _selected:
		return
	_selected = on
	var t := create_tween()
	t.tween_property(self, "position:y", -18.0 if on else 0.0, 0.1)


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		pressed_card.emit(self)
		accept_event()
