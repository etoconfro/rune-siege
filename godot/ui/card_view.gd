## Карта в руке: золотая рамка с кромкой, обложка со скруглёнными углами, цена в
## фиолетовом камне, название. Пока не хватает маны — серая, сверху тёмная шторка
## (сколько ещё ждать). Анимации: нажатие, выбор (подъём, свечение, покачивание),
## блик и прыжок, когда карта становится доступной, приезд новой карты.
class_name CardView
extends Control

signal pressed_card(view: CardView)

const ART := "res://assets/cards/%s.webp"
const ART_SHADER := preload("res://ui/card_art.gdshader")

var index := -1
var card: Dictionary = {}
var locked := false
## Где карта стоит в руке (задаёт hud), от этой точки считаются подъём и покачивание.
var home := Vector2.ZERO
var _small := false
var _glow := Panel.new()
var _frame: SkinBox
var _art := TextureRect.new()
var _art_mat := ShaderMaterial.new()
var _cost := Label.new()
var _name: Label
var _gem: SkinBox
var _selected := false
var _lift := 0.0
var _clock := 0.0
var _press := 1.0
var _pop := 1.0
var _gray := -1.0
var _arriving := false
var _arrive_scale := 1.0
static var _textures := {}


func _init(small := false) -> void:
	_small = small
	mouse_filter = Control.MOUSE_FILTER_STOP
	# Свечение выбранной карты: яркая кайма вокруг рамки и мягкий ореол.
	var glow_style := StyleBoxFlat.new()
	glow_style.draw_center = false
	glow_style.set_corner_radius_all(16)
	glow_style.set_border_width_all(4)
	glow_style.border_color = Color("#fff4b8")
	glow_style.set_expand_margin_all(5)
	glow_style.shadow_color = Color(1, 0.86, 0.35, 0.9)
	glow_style.shadow_size = 20
	_glow.add_theme_stylebox_override("panel", glow_style)
	_glow.set_anchors_preset(Control.PRESET_FULL_RECT)
	_glow.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_glow.visible = false
	add_child(_glow)
	_frame = SkinBox.new(Color("#ffe9a6"), Color("#c98b2c"), 12.0 if not small else 9.0)
	_frame.border_color = Color("#5a3510")
	_frame.border = 2.5 if not small else 2.0
	_frame.rim = 5.0 if not small else 3.0
	_frame.rim_color = Color("#7a4c12")
	_frame.gloss = 0.35
	_frame.shadow = 0.5
	_frame.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(_frame)
	var m := 5.0 if not small else 4.0
	_art.set_anchors_preset(Control.PRESET_FULL_RECT)
	_art.offset_left = m
	_art.offset_top = m
	_art.offset_right = -m
	_art.offset_bottom = -m - _frame.rim
	_art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_art_mat.shader = ART_SHADER
	_art_mat.set_shader_parameter("radius", 8.0 if not small else 6.0)
	_art.material = _art_mat
	_art.resized.connect(func(): _art_mat.set_shader_parameter("size", _art.size))
	add_child(_art)
	if not small:
		_name = Label.new()
		_name.anchor_left = 0
		_name.anchor_right = 1
		_name.anchor_top = 1
		_name.anchor_bottom = 1
		_name.offset_top = -36
		_name.offset_bottom = -10
		_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		_name.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		_name.add_theme_font_size_override("font_size", 15)
		_name.add_theme_color_override("font_color", Color("#fff6dc"))
		_name.add_theme_color_override("font_outline_color", Color(0.1, 0.05, 0.15, 0.9))
		_name.add_theme_constant_override("outline_size", 6)
		_name.autowrap_mode = TextServer.AUTOWRAP_OFF
		_name.clip_text = true
		_name.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(_name)
	_gem = SkinBox.new(Color("#f0a2ff"), Color("#8a2bc4"))
	_gem.circle = true
	_gem.border_color = Color("#fbeaff")
	_gem.border = 3.0 if not small else 2.0
	_gem.gloss = 0.45
	_gem.shadow = 0.45
	var g := 44.0 if not small else 30.0
	_gem.position = Vector2(-9, -9) if not small else Vector2(-7, -7)
	_gem.size = Vector2(g, g)
	add_child(_gem)
	_cost.set_anchors_preset(Control.PRESET_FULL_RECT)
	_cost.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_cost.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_cost.add_theme_font_override("font", preload("res://ui/fonts/rubik_black.tres"))
	_cost.add_theme_font_size_override("font_size", 27 if not small else 18)
	_cost.add_theme_color_override("font_color", Color.WHITE)
	_cost.add_theme_color_override("font_outline_color", Color("#3a1050"))
	_cost.add_theme_constant_override("outline_size", 8 if not small else 6)
	_cost.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_gem.add_child(_cost)
	pivot_offset = size / 2
	resized.connect(func(): pivot_offset = Vector2(size.x / 2, size.y))


## Показать карту. true — карта сменилась.
func show_card(c: Dictionary) -> bool:
	if c.get("id") == card.get("id"):
		return false
	card = c
	var id: String = c["id"]
	if not _textures.has(id):
		_textures[id] = load(ART % id)
	_art.texture = _textures[id]
	_cost.text = str(int(c["cost"]))
	if _name:
		_name.text = c["name"]
	return true


## Новая карта приезжает в руку из окошка «Дальше» (from — его место в руке).
func arrive(from: Vector2, delay := 0.0) -> void:
	_arriving = true
	position = from
	modulate.a = 0.0
	var t := create_tween().set_parallel(true)
	t.tween_property(self, "position", home, 0.34).set_delay(delay).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	t.tween_property(self, "modulate:a", 1.0, 0.1).set_delay(delay)
	_arrive_scale = 0.55
	t.tween_property(self, "_arrive_scale", 1.0, 0.4).set_delay(delay).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	t.chain().tween_callback(func(): _arriving = false)


## need — доля маны, которой ещё не хватает (0 — карта готова).
func set_need(need: float) -> void:
	var was := locked
	locked = need > 0.0
	_art_mat.set_shader_parameter("need", need)
	if was and not locked:
		# Карта стала доступна: блик пробегает по обложке и карта подпрыгивает.
		_pop = 0.0
		var t := create_tween()
		t.tween_method(func(v): _art_mat.set_shader_parameter("shine", v), -0.3, 1.6, 0.45)
		t.tween_callback(func(): _art_mat.set_shader_parameter("shine", -1.0))


func set_selected(on: bool) -> void:
	if on == _selected:
		return
	_selected = on
	_glow.visible = on
	if on:
		_clock = 0.0


func _process(delta: float) -> void:
	_clock += delta
	var want_gray := 1.0 if locked else 0.0
	if _gray != want_gray:
		_gray = want_gray if _gray < 0.0 else move_toward(_gray, want_gray, delta * 6.0)
		_art_mat.set_shader_parameter("gray", _gray * 0.85)
		_frame.top = Color("#ffe9a6").lerp(Color("#cfc6d8"), _gray)
		_frame.bottom = Color("#c98b2c").lerp(Color("#6d6378"), _gray)
	_lift = lerpf(_lift, 1.0 if _selected else 0.0, 1.0 - exp(-delta * 18.0))
	_press = move_toward(_press, 1.0, delta * 3.0)
	_pop = minf(1.0, _pop + delta * 3.2)
	var pop := 0.12 * sin(PI * _pop) * (1.0 - _pop)
	var bob := sin(_clock * 4.2) * 3.0 * _lift
	if home != Vector2.ZERO and not _arriving:
		position = Vector2(home.x, home.y - 20.0 * _lift + bob)
	var s := (1.0 + 0.06 * _lift + pop) * lerpf(0.92, 1.0, _press) * _arrive_scale
	scale = Vector2(s, s)
	if _selected:
		_glow.modulate.a = 0.65 + 0.35 * sin(_clock * 6.0)


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		_press = 0.0
		pressed_card.emit(self)
		accept_event()
