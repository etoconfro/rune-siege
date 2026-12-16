## Интерфейс боя: шапка (счёт, время), рука из 4 карт, следующая карта, мана,
## постановка карт (перетащить или коснуться карты, затем поля), итог матча.
## Как src/hand.ts и src/main.ts в браузерной версии.
extends CanvasLayer

const TOP_H := 78.0
const BOTTOM_H := 292.0
const BLUE := Color("#3f7dff")
const RED := Color("#ff4b3a")

var battle: Node
var arena: Node
var sounds := Sounds.new()

var _top := Control.new()
var _bottom := Panel.new()
var _cards: Array[CardView] = []
var _next_card := CardView.new(true)
var _mana_bg := Panel.new()
var _mana_fill := Panel.new()
var _mana_label: Label
var _mana_ticks := Control.new()
var _time: Label
var _phase: Label
var _score_me := Label.new()
var _score_foe := Label.new()
var _hint: Label
var _ghost := TextureRect.new()
var _result := Control.new()
var _enemy_plays := VBoxContainer.new()

var _selected := -1
var _drag := -1
var _drag_start := Vector2.ZERO
var _dragging := false
var _shown_mana := -1
var _crowns := {"player": 0, "enemy": 0}
var _announced := {}


func _ready() -> void:
	battle = get_parent().get_node("Battle")
	arena = get_parent().get_node("Arena")
	add_child(sounds)
	_build_top()
	_build_bottom()
	_build_result()
	_ghost.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ghost.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_ghost.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	_ghost.size = Vector2(96, 120)
	_ghost.modulate = Color(1, 1, 1, 0.85)
	_ghost.visible = false
	add_child(_ghost)
	_enemy_plays.position = Vector2(12, TOP_H + 8)
	_enemy_plays.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_enemy_plays)
	battle.sound.connect(sounds.play)
	battle.enemy_played.connect(_show_enemy_card)
	battle.tower_fallen.connect(_on_tower_fallen)
	battle.match_started.connect(_on_match_started)
	get_viewport().size_changed.connect(_layout)
	_layout()
	_on_match_started()


func _label(text: String, size: int, color := Color.WHITE, outline := Color(0, 0, 0, 0.6)) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_outline_color", outline)
	l.add_theme_constant_override("outline_size", 8)
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _style(bg: Color, radius := 12, border := Color.TRANSPARENT, width := 0) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.set_corner_radius_all(radius)
	s.border_color = border
	s.set_border_width_all(width)
	return s


func _build_top() -> void:
	_top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_top)
	var bar := Panel.new()
	bar.add_theme_stylebox_override("panel", _style(Color(0.1, 0.08, 0.14, 0.78), 0))
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top.add_child(bar)
	for side in ["me", "foe"]:
		var badge := Panel.new()
		var c := BLUE if side == "me" else RED
		badge.add_theme_stylebox_override("panel", _style(c.darkened(0.25), 14, c.lightened(0.3), 3))
		badge.size = Vector2(150, 54)
		badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
		badge.name = "Badge_" + side
		bar.add_child(badge)
		var who := _label("Вы" if side == "me" else "Бот", 22)
		who.position = Vector2(14, 12)
		badge.add_child(who)
		var score := _score_me if side == "me" else _score_foe
		score.add_theme_font_size_override("font_size", 34)
		score.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0.6))
		score.add_theme_constant_override("outline_size", 8)
		score.text = "0"
		score.position = Vector2(100, 4)
		score.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var crown := _label("♛", 26, Color("#ffd45c"))
		crown.position = Vector2(70, 10)
		badge.add_child(crown)
		badge.add_child(score)
	_time = _label("3:00", 40, Color("#fff6dc"))
	_time.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	bar.add_child(_time)
	_phase = _label("", 18, Color("#ffd45c"))
	_phase.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	bar.add_child(_phase)


func _build_bottom() -> void:
	_bottom.add_theme_stylebox_override("panel", _style(Color("#1d1726"), 0, Color("#5b4a33"), 0))
	_bottom.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(_bottom)
	for i in 4:
		var v := CardView.new()
		v.index = i
		v.pressed_card.connect(_on_card_pressed)
		_bottom.add_child(v)
		_cards.append(v)
	_next_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bottom.add_child(_next_card)
	var next_label := _label("Дальше", 16, Color("#c9bfd6"))
	next_label.name = "NextLabel"
	_bottom.add_child(next_label)
	_mana_bg.add_theme_stylebox_override("panel", _style(Color("#2c2140"), 12, Color("#7a5aa0"), 2))
	_mana_bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bottom.add_child(_mana_bg)
	_mana_fill.add_theme_stylebox_override("panel", _style(Color("#c254f0"), 10))
	_mana_fill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_mana_bg.add_child(_mana_fill)
	_mana_ticks.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_mana_ticks.draw.connect(_draw_ticks)
	_mana_bg.add_child(_mana_ticks)
	var gem := Panel.new()
	gem.add_theme_stylebox_override("panel", _style(Color("#b04ee0"), 30, Color("#f3d7ff"), 3))
	gem.size = Vector2(52, 52)
	gem.name = "Gem"
	gem.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bottom.add_child(gem)
	_mana_label = _label("5", 30, Color.WHITE, Color("#3a1050"))
	_mana_label.set_anchors_preset(Control.PRESET_FULL_RECT)
	_mana_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_mana_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	gem.add_child(_mana_label)
	_hint = _label("Перетащите карту на поле или коснитесь карты, затем поля", 16, Color("#c9bfd6"))
	_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_bottom.add_child(_hint)


func _draw_ticks() -> void:
	var w := _mana_ticks.size.x
	for i in range(1, 10):
		var x := w * i / 10.0
		_mana_ticks.draw_line(Vector2(x, 3), Vector2(x, _mana_ticks.size.y - 3), Color(0, 0, 0, 0.35), 2)


func _layout() -> void:
	var vs: Vector2 = get_viewport().get_visible_rect().size
	var bar: Panel = _top.get_child(0)
	bar.size = Vector2(vs.x, TOP_H)
	bar.get_node("Badge_me").position = Vector2(12, 12)
	bar.get_node("Badge_foe").position = Vector2(vs.x - 162, 12)
	_time.position = Vector2(vs.x / 2 - 100, 2)
	_time.size = Vector2(200, 50)
	_phase.position = Vector2(vs.x / 2 - 150, 48)
	_phase.size = Vector2(300, 24)
	_bottom.position = Vector2(0, vs.y - BOTTOM_H)
	_bottom.size = Vector2(vs.x, BOTTOM_H)
	var margin := 12.0
	var next_w := 84.0
	var gap := 10.0
	var card_w := minf(150.0, (vs.x - margin * 2 - next_w - gap * 4) / 4.0)
	var card_h := card_w * 1.22
	var total := card_w * 4 + gap * 3 + gap + next_w
	var x0 := (vs.x - total) / 2.0
	for i in 4:
		_cards[i].position = Vector2(x0 + i * (card_w + gap), 34)
		_cards[i].size = Vector2(card_w, card_h)
	_next_card.size = Vector2(next_w, next_w * 1.22)
	_next_card.position = Vector2(x0 + 4 * (card_w + gap), 34 + card_h - next_w * 1.22)
	var nl: Label = _bottom.get_node("NextLabel")
	nl.position = _next_card.position + Vector2(8, -26)
	var gem: Panel = _bottom.get_node("Gem")
	gem.position = Vector2(x0, 34 + card_h + 18)
	_mana_bg.position = Vector2(x0 + 40, 34 + card_h + 28)
	_mana_bg.size = Vector2(total - 40, 32)
	_mana_ticks.size = _mana_bg.size
	_mana_ticks.queue_redraw()
	_hint.position = Vector2(0, 4)
	_hint.size = Vector2(vs.x, 24)
	_result.size = vs
	(_result.get_node("Dim") as ColorRect).size = vs
	arena.set_insets(TOP_H, BOTTOM_H)


func _on_match_started() -> void:
	_select(-1)
	sounds.music(true)
	_result.visible = false
	_crowns = {"player": 0, "enemy": 0}
	_announced.clear()
	_shown_mana = -1
	for c in _enemy_plays.get_children():
		c.queue_free()


func _process(_delta: float) -> void:
	var sim: Simulation = battle.sim
	if _selected >= 0:
		arena.placement.refresh_selection(sim.grid)
	var me: PlayerCards = sim.players[battle.local]
	for i in 4:
		var card: Dictionary = me.hand[i]
		_cards[i].show_card(card)
		var cost := float(card["cost"])
		var need := 0.0 if me.mana >= cost else minf(1.0, (cost - me.mana - me.mana_progress()) / cost)
		_cards[i].set_need(need)
	_next_card.show_card(me.deck[0])
	var level := (me.mana + me.mana_progress()) / 10.0
	_mana_fill.size = Vector2(maxf(0.0, _mana_bg.size.x * level), _mana_bg.size.y)
	if me.mana != _shown_mana:
		_shown_mana = me.mana
		_mana_label.text = str(me.mana)
	var m: MatchState = sim.match_state
	var t := m.seconds_left()
	_time.text = "%d:%02d" % [t / 60, t % 60]
	_time.add_theme_color_override("font_color", Color("#ff6b5a") if t <= 10 and m.result == "" else Color("#fff6dc"))
	_phase.text = "Овертайм · ×2 мана" if m.overtime else ("×2 мана" if m.double_mana() else "")
	var foe := "enemy" if battle.local == "player" else "player"
	_score_me.text = str(m.crowns[battle.local])
	_score_foe.text = str(m.crowns[foe])
	if m.double_mana() and not m.overtime and not _announced.has("double"):
		_announced["double"] = true
		_announce("×2 мана!", Color("#e09bff"))
		sounds.play("last-minute")
	if m.overtime and not _announced.has("overtime"):
		_announced["overtime"] = true
		_announce("Овертайм!", Color("#ffb347"))
		sounds.play("last-minute")
	if m.result != "" and not _result.visible:
		_show_result(m)


# ---------- Постановка карт ----------

func _on_card_pressed(view: CardView) -> void:
	if battle.sim.match_state.result != "" or battle.watch:
		return
	_drag = view.index
	_drag_start = get_viewport().get_mouse_position()
	_dragging = false
	_select(view.index, true)


## Выбор карты: подсветка поля. keep — не снимать выбор при повторном касании (начало перетаскивания).
func _select(index: int, keep := false) -> void:
	if index == _selected and not keep:
		index = -1
	if index >= 0 and index != _selected:
		sounds.play("card-pick")
	_selected = index
	for v in _cards:
		v.set_selected(v.index == index)
	var me: PlayerCards = battle.sim.players[battle.local]
	arena.placement.sim = battle.sim
	arena.placement.select(me.hand[index] if index >= 0 else {}, battle.local)
	if index >= 0:
		_hint.text = "%s — коснитесь поля или перетащите карту" % me.hand[index]["name"]
	else:
		_hint.text = "Перетащите карту на поле или коснитесь карты, затем поля"


func _input(event: InputEvent) -> void:
	if _drag < 0:
		return
	if event is InputEventMouseMotion:
		var p: Vector2 = event.position
		if not _dragging and p.distance_to(_drag_start) > 8:
			_dragging = true
			_ghost.texture = _cards[_drag]._art.texture
		if _dragging:
			var over := _over_field(p)
			_ghost.visible = not over
			_ghost.position = p - _ghost.size / 2
			_hover(p)
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
		var index := _drag
		_drag = -1
		_ghost.visible = false
		if _dragging:
			_dragging = false
			if not _try_play(index, event.position):
				arena.placement.hover(battle.sim.grid, null)
		else:
			# Касание без перетаскивания: карта выбрана, следующее касание поля её ставит.
			if _selected == index and _cards[index].get_meta("was_selected", false):
				_select(-1)
			else:
				_cards[index].set_meta("was_selected", true)
			for v in _cards:
				if v.index != index:
					v.set_meta("was_selected", false)
		get_viewport().set_input_as_handled()


func _unhandled_input(event: InputEvent) -> void:
	if _selected < 0 or _drag >= 0:
		return
	if event is InputEventMouseMotion:
		_hover(event.position)
	elif event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
		_try_play(_selected, event.position)


func _over_field(p: Vector2) -> bool:
	return p.y > TOP_H and p.y < get_viewport().get_visible_rect().size.y - BOTTOM_H


func _hover(p: Vector2) -> void:
	var grid: BattleGrid = battle.sim.grid
	if not _over_field(p):
		arena.placement.hover(grid, null)
		return
	arena.placement.hover(grid, arena.screen_to_sim(p, true))


## Сыграть карту в точку экрана. false — мимо поля, не хватает маны или некуда ставить.
func _try_play(index: int, p: Vector2) -> bool:
	if not _over_field(p):
		return false
	if _cards[index].locked:
		sounds.play("no-mana")
		return false
	var grid: BattleGrid = battle.sim.grid
	var spot: SimPos = arena.placement.snap(grid, arena.screen_to_sim(p, true))
	if spot == null:
		return false
	battle.play_card(index, spot)
	_cards[index].set_meta("was_selected", false)
	_select(-1)
	return true


# ---------- Сообщения ----------

func _announce(text: String, color: Color) -> void:
	var l := _label(text, 64, color, Color(0.1, 0.05, 0.15, 0.9))
	l.add_theme_constant_override("outline_size", 14)
	var vs: Vector2 = get_viewport().get_visible_rect().size
	l.size = Vector2(vs.x, 90)
	l.position = Vector2(0, vs.y * 0.38)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.pivot_offset = l.size / 2
	l.scale = Vector2(0.4, 0.4)
	add_child(l)
	var t := l.create_tween()
	t.tween_property(l, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	t.tween_interval(1.2)
	t.tween_property(l, "modulate:a", 0.0, 0.4)
	t.tween_callback(l.queue_free)


## Сыгранная ботом карта выезжает слева под шапкой.
func _show_enemy_card(id: String) -> void:
	var v := CardView.new(true)
	v.custom_minimum_size = Vector2(70, 86)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_enemy_plays.add_child(v)
	_enemy_plays.move_child(v, 0)
	v.show_card(Cards.by_id(id))
	v.modulate = Color(1, 0.85, 0.85)
	while _enemy_plays.get_child_count() > 3:
		var last := _enemy_plays.get_child(_enemy_plays.get_child_count() - 1)
		_enemy_plays.remove_child(last)
		last.queue_free()
	var t := v.create_tween()
	t.tween_interval(1.8)
	t.tween_property(v, "modulate:a", 0.0, 0.4)
	t.tween_callback(v.queue_free)


## Корона вылетает из павшей башни и летит к счёту победившей стороны.
func _on_tower_fallen(side: String, world: Vector3) -> void:
	var winner := "enemy" if side == "player" else "player"
	var start: Vector2 = arena.world_to_screen(world + Vector3(0, 3, 0))
	var bar: Panel = _top.get_child(0)
	var badge: Panel = bar.get_node("Badge_me" if winner == battle.local else "Badge_foe")
	var crown := _label("♛", 56, Color("#ffd45c"), Color("#7a4a00"))
	crown.position = start - Vector2(20, 30)
	crown.pivot_offset = Vector2(20, 30)
	add_child(crown)
	var t := crown.create_tween()
	t.tween_property(crown, "scale", Vector2(1.6, 1.6), 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	t.tween_interval(0.25)
	t.set_parallel(true)
	t.tween_property(crown, "position", badge.position + Vector2(60, -4), 0.7).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN_OUT)
	t.tween_property(crown, "scale", Vector2(0.6, 0.6), 0.7)
	t.set_parallel(false)
	t.tween_callback(sounds.play.bind("crown"))
	t.tween_callback(crown.queue_free)


# ---------- Итог ----------

func _build_result() -> void:
	_result.mouse_filter = Control.MOUSE_FILTER_STOP
	_result.visible = false
	add_child(_result)
	var dim := ColorRect.new()
	dim.name = "Dim"
	dim.color = Color(0.05, 0.03, 0.08, 0.72)
	_result.add_child(dim)
	var box := VBoxContainer.new()
	box.name = "Box"
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_theme_constant_override("separation", 14)
	_result.add_child(box)
	var art := TextureRect.new()
	art.name = "Art"
	art.custom_minimum_size = Vector2(420, 300)
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	box.add_child(art)
	var title := _label("Победа", 60, Color("#ffd45c"), Color("#4a2a00"))
	title.name = "Title"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(title)
	var score := _label("", 30, Color.WHITE)
	score.name = "Score"
	score.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(score)
	var again := Button.new()
	again.text = "Ещё раз"
	again.custom_minimum_size = Vector2(260, 70)
	again.add_theme_font_size_override("font_size", 30)
	again.add_theme_stylebox_override("normal", _style(Color("#3f7dff"), 18, Color("#bcd3ff"), 3))
	again.add_theme_stylebox_override("hover", _style(Color("#5a91ff"), 18, Color("#ffffff"), 3))
	again.add_theme_stylebox_override("pressed", _style(Color("#2c5ed0"), 18, Color("#bcd3ff"), 3))
	again.pressed.connect(func():
		sounds.play("button")
		battle.restart())
	var row := CenterContainer.new()
	row.add_child(again)
	box.add_child(row)


func _show_result(m: MatchState) -> void:
	_select(-1)
	var mine := "draw" if m.result == "draw" else ("win" if m.result == battle.local else "loss")
	sounds.music(false)
	sounds.play("defeat" if mine == "loss" else "victory")
	var box: VBoxContainer = _result.get_node("Box")
	(box.get_node("Art") as TextureRect).texture = load("res://assets/ui/%s.webp" % ("defeat" if mine == "loss" else "victory"))
	(box.get_node("Title") as Label).text = {"win": "Победа", "loss": "Поражение", "draw": "Ничья"}[mine]
	var foe := "enemy" if battle.local == "player" else "player"
	(box.get_node("Score") as Label).text = "Вы %d : %d Бот" % [m.crowns[battle.local], m.crowns[foe]]
	var vs: Vector2 = get_viewport().get_visible_rect().size
	box.position = Vector2((vs.x - 440) / 2, vs.y * 0.18)
	box.size = Vector2(440, 0)
	_result.visible = true
	_result.modulate.a = 0
	create_tween().tween_property(_result, "modulate:a", 1.0, 0.4).set_delay(1.2)
