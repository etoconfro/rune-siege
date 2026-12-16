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
var _bottom := Control.new()
var _cards: Array[CardView] = []
var _next_card := CardView.new(true)
var _mana_bg: SkinBox
var _mana_fill: SkinBox
var _mana_part: SkinBox
var _mana_gem: SkinBox
var _mana_label: Label
var _mana_ticks := Control.new()
var _time: Label
var _time_pill: SkinBox
var _phase: Label
var _phase_pill: SkinBox
var _crown_icons := {"me": [], "foe": []}
var _hint: Label
var _ghost := CardView.new(true)
var _ghost_tilt := 0.0
var _result := Control.new()
var _enemy_plays := VBoxContainer.new()
var _mana_shake := 0.0
var _gem_pulse := 0.0
var _last_second := -1
var _shown_crowns := {"me": 0, "foe": 0}
var _clock := 0.0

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
	_ghost.size = Vector2(92, 112)
	_ghost.pivot_offset = _ghost.size / 2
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
	var bar := SkinBox.new(Color(0.09, 0.07, 0.14, 0.92), Color(0.12, 0.09, 0.18, 0.8), 0.0)
	bar.gloss = 0.0
	bar.border = 0.0
	bar.name = "Bar"
	_top.add_child(bar)
	var edge := ColorRect.new()
	edge.name = "Edge"
	edge.color = Color("#e9c46a", 0.55)
	edge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top.add_child(edge)
	for side in ["me", "foe"]:
		var c := BLUE if side == "me" else RED
		var badge := SkinBox.new(c.lightened(0.25), c.darkened(0.3), 14.0)
		badge.rim = 4.0
		badge.rim_color = c.darkened(0.6)
		badge.border_color = Color(0.05, 0.03, 0.1, 0.8)
		badge.gloss = 0.3
		badge.shadow = 0.4
		badge.size = Vector2(176, 58)
		badge.name = "Badge_" + side
		_top.add_child(badge)
		var who := _label("Вы" if side == "me" else "Бот", 21)
		who.position = Vector2(12, 12)
		badge.add_child(who)
		for i in 3:
			var crown := CrownIcon.new()
			crown.size = Vector2(30, 28)
			crown.pivot_offset = crown.size / 2
			crown.position = Vector2(66 + i * 34, 12)
			badge.add_child(crown)
			_crown_icons[side].append(crown)
	_time_pill = SkinBox.new(Color("#4a3c68"), Color("#1e1830"), 22.0)
	_time_pill.border_color = Color("#e9c46a", 0.8)
	_time_pill.border = 2.5
	_time_pill.rim = 4.0
	_time_pill.rim_color = Color(0, 0, 0, 0.5)
	_time_pill.gloss = 0.25
	_time_pill.shadow = 0.4
	_time_pill.size = Vector2(124, 52)
	_top.add_child(_time_pill)
	_time = _label("3:00", 32, Color("#fff6dc"))
	_time.add_theme_font_override("font", preload("res://ui/fonts/rubik_black.tres"))
	_time.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_time.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_time.size = Vector2(124, 48)
	_time.pivot_offset = _time.size / 2
	_time_pill.add_child(_time)
	_phase_pill = SkinBox.new(Color("#f39cff"), Color("#9b3bd6"), 10.0)
	_phase_pill.border_color = Color(0.2, 0.05, 0.3, 0.8)
	_phase_pill.gloss = 0.35
	_phase_pill.size = Vector2(150, 24)
	_phase_pill.pivot_offset = _phase_pill.size / 2
	_phase_pill.visible = false
	_top.add_child(_phase_pill)
	_phase = _label("", 15, Color.WHITE, Color(0.25, 0.05, 0.35, 0.9))
	_phase.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_phase.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_phase.size = _phase_pill.size
	_phase_pill.add_child(_phase)


func _build_bottom() -> void:
	_bottom.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(_bottom)
	var tray := SkinBox.new(Color("#33284a"), Color("#120d1a"), 0.0)
	tray.name = "Tray"
	tray.gloss = 0.0
	tray.border = 0.0
	_bottom.add_child(tray)
	var lip := SkinBox.new(Color("#ffe2a0"), Color("#9a6a24"), 0.0)
	lip.name = "Lip"
	lip.gloss = 0.0
	lip.border = 0.0
	_bottom.add_child(lip)
	_hint = _label("Перетащите карту на поле или коснитесь карты, затем поля", 15, Color("#b9aed0"), Color(0, 0, 0, 0.5))
	_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_bottom.add_child(_hint)
	for i in 4:
		var v := CardView.new()
		v.index = i
		v.pressed_card.connect(_on_card_pressed)
		_bottom.add_child(v)
		_cards.append(v)
	_next_card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bottom.add_child(_next_card)
	var next_label := _label("Дальше", 14, Color("#e8dcf5"), Color(0, 0, 0, 0.6))
	next_label.name = "NextLabel"
	next_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_bottom.add_child(next_label)
	_mana_bg = SkinBox.new(Color("#120a1c"), Color("#2f2147"), 15.0)
	_mana_bg.border_color = Color(0, 0, 0, 0.7)
	_mana_bg.gloss = 0.0
	_mana_bg.shadow = 0.0
	_bottom.add_child(_mana_bg)
	_mana_part = SkinBox.new(Color("#d9a6ff", 0.4), Color("#a35ee0", 0.4), 13.0)
	_mana_part.border = 0.0
	_mana_part.gloss = 0.0
	_mana_bg.add_child(_mana_part)
	_mana_fill = SkinBox.new(Color("#ff9cff"), Color("#9e34dc"), 13.0)
	_mana_fill.border_color = Color(0.3, 0.05, 0.4, 0.7)
	_mana_fill.border = 1.5
	_mana_fill.gloss = 0.45
	_mana_bg.add_child(_mana_fill)
	_mana_ticks.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_mana_ticks.draw.connect(_draw_ticks)
	_mana_bg.add_child(_mana_ticks)
	_mana_gem = SkinBox.new(Color("#f6b0ff"), Color("#7d22b8"))
	_mana_gem.circle = true
	_mana_gem.border = 3.0
	_mana_gem.border_color = Color("#fbeaff")
	_mana_gem.gloss = 0.5
	_mana_gem.shadow = 0.5
	_mana_gem.size = Vector2(58, 58)
	_mana_gem.pivot_offset = _mana_gem.size / 2
	_bottom.add_child(_mana_gem)
	_mana_label = _label("5", 30, Color.WHITE, Color("#3a1050"))
	_mana_label.add_theme_font_override("font", preload("res://ui/fonts/rubik_black.tres"))
	_mana_label.set_anchors_preset(Control.PRESET_FULL_RECT)
	_mana_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_mana_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_mana_gem.add_child(_mana_label)


func _draw_ticks() -> void:
	var w := _mana_ticks.size.x
	for i in range(1, 10):
		var x := w * i / 10.0
		_mana_ticks.draw_line(Vector2(x, 4), Vector2(x, _mana_ticks.size.y - 4), Color(0.05, 0, 0.1, 0.45), 2)


func _layout() -> void:
	var vs: Vector2 = get_viewport().get_visible_rect().size
	var bar: SkinBox = _top.get_node("Bar")
	bar.size = Vector2(vs.x, TOP_H)
	var edge: ColorRect = _top.get_node("Edge")
	edge.position = Vector2(0, TOP_H - 2)
	edge.size = Vector2(vs.x, 2)
	_top.get_node("Badge_me").position = Vector2(10, 9)
	_top.get_node("Badge_foe").position = Vector2(vs.x - 186, 9)
	_time_pill.position = Vector2(vs.x / 2 - 62, 4)
	_phase_pill.position = Vector2(vs.x / 2 - 75, TOP_H - 14)
	_bottom.position = Vector2(0, vs.y - BOTTOM_H)
	_bottom.size = Vector2(vs.x, BOTTOM_H)
	(_bottom.get_node("Tray") as Control).size = Vector2(vs.x, BOTTOM_H)
	var lip: Control = _bottom.get_node("Lip")
	lip.size = Vector2(vs.x, 4)
	var margin := 12.0
	var next_w := 84.0
	var gap := 10.0
	var card_w := minf(150.0, (vs.x - margin * 2 - next_w - gap * 4) / 4.0)
	var card_h := card_w * 1.24
	var total := card_w * 4 + gap * 3 + gap + next_w
	var x0 := (vs.x - total) / 2.0
	for i in 4:
		_cards[i].home = Vector2(x0 + i * (card_w + gap), 36)
		_cards[i].position = _cards[i].home
		_cards[i].size = Vector2(card_w, card_h)
	_next_card.size = Vector2(next_w, next_w * 1.24)
	_next_card.position = Vector2(x0 + 4 * (card_w + gap), 36 + card_h - next_w * 1.24)
	var nl: Label = _bottom.get_node("NextLabel")
	nl.position = _next_card.position + Vector2(0, -24)
	nl.size = Vector2(next_w, 20)
	_mana_gem.position = Vector2(x0 - 4, 36 + card_h + 16)
	_mana_bg.position = Vector2(x0 + 44, 36 + card_h + 27)
	_mana_bg.size = Vector2(total - 44, 34)
	_mana_ticks.size = _mana_bg.size
	_mana_ticks.queue_redraw()
	_hint.position = Vector2(0, 8)
	_hint.size = Vector2(vs.x, 22)
	_result.size = vs
	(_result.get_node("Dim") as ColorRect).size = vs
	arena.set_insets(TOP_H, BOTTOM_H)


func _on_match_started() -> void:
	_select(-1)
	sounds.music(true)
	_result.visible = false
	if _result.has_meta("breathe"):
		(_result.get_meta("breathe") as Tween).kill()
		_result.remove_meta("breathe")
	_crowns = {"player": 0, "enemy": 0}
	_announced.clear()
	_shown_mana = -1
	_shown_crowns = {"me": -1, "foe": -1}
	for c in _enemy_plays.get_children():
		c.queue_free()


func _process(delta: float) -> void:
	_clock += delta
	var sim: Simulation = battle.sim
	if _selected >= 0:
		arena.placement.refresh_selection(sim.grid)
	var me: PlayerCards = sim.players[battle.local]
	var dealt := 0
	for i in 4:
		var card: Dictionary = me.hand[i]
		if _cards[i].show_card(card):
			# Новая карта приезжает из окошка «Дальше»; в начале боя — по очереди.
			_cards[i].arrive(_next_card.position, dealt * 0.07)
			dealt += 1
		var cost := float(card["cost"])
		var need := 0.0 if me.mana >= cost else minf(1.0, (cost - me.mana - me.mana_progress()) / cost)
		_cards[i].set_need(need)
	_next_card.show_card(me.deck[0])
	_update_mana(me, delta)
	var m: MatchState = sim.match_state
	_update_time(m)
	var foe := "enemy" if battle.local == "player" else "player"
	_update_crowns("me", m.crowns[battle.local])
	_update_crowns("foe", m.crowns[foe])
	if m.double_mana() and not m.overtime and not _announced.has("double"):
		_announced["double"] = true
		_announce("×2 мана!", Color("#e09bff"))
		sounds.play("last-minute")
	if m.overtime and not _announced.has("overtime"):
		_announced["overtime"] = true
		_announce("Овертайм!", Color("#ffb347"))
		sounds.play("last-minute")
	if _ghost.visible:
		_ghost.rotation = lerpf(_ghost.rotation, _ghost_tilt, 1.0 - exp(-delta * 14.0))
		_ghost_tilt = lerpf(_ghost_tilt, 0.0, 1.0 - exp(-delta * 6.0))
	if m.result != "" and not _result.visible:
		_show_result(m)


## Мана: целые деления — яркие, копящееся — светлое. Камень подпрыгивает на каждую
## новую ману, на полной мане мерцает; при нехватке полоса дрожит и краснеет.
func _update_mana(me: PlayerCards, delta: float) -> void:
	var w := _mana_bg.size.x
	var whole := float(me.mana) / 10.0
	var level := (me.mana + me.mana_progress()) / 10.0
	_mana_fill.visible = me.mana > 0
	_mana_fill.size = Vector2(maxf(26.0, w * whole), _mana_bg.size.y)
	_mana_part.size = Vector2(maxf(0.0, w * level), _mana_bg.size.y)
	if me.mana != _shown_mana:
		if _shown_mana >= 0 and me.mana > _shown_mana:
			_gem_pulse = 1.0
		_shown_mana = me.mana
		_mana_label.text = str(me.mana)
	_gem_pulse = maxf(0.0, _gem_pulse - delta * 4.0)
	var full := 0.06 * (0.5 + 0.5 * sin(_clock * 5.0)) if me.mana >= 10 else 0.0
	_mana_gem.scale = Vector2.ONE * (1.0 + 0.22 * sin(PI * _gem_pulse) + full)
	_mana_shake = maxf(0.0, _mana_shake - delta * 3.0)
	var shake := sin(_clock * 60.0) * 7.0 * _mana_shake
	_mana_bg.position.x = _mana_gem.position.x + 48 + shake
	_mana_fill.top = Color("#ff9cff").lerp(Color("#ff6a5a"), _mana_shake)
	_mana_fill.bottom = Color("#9e34dc").lerp(Color("#c4231c"), _mana_shake)


## Время: в последние 10 секунд таблица краснеет, цифры подпрыгивают каждую секунду.
func _update_time(m: MatchState) -> void:
	var t := m.seconds_left()
	_time.text = "%d:%02d" % [t / 60, t % 60]
	var hurry := t <= 10 and m.result == ""
	_time_pill.top = Color("#ff6b5a") if hurry else Color("#4a3c68")
	_time_pill.bottom = Color("#8a1a14") if hurry else Color("#1e1830")
	if hurry and t != _last_second:
		_time.scale = Vector2(1.35, 1.35)
		_time.create_tween().tween_property(_time, "scale", Vector2.ONE, 0.3).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	_last_second = t
	var text := "Овертайм · ×2 мана" if m.overtime else ("×2 мана" if m.double_mana() else "")
	if text != _phase.text:
		_phase.text = text
		_phase_pill.visible = text != ""
		_phase_pill.size.x = 190.0 if m.overtime else 110.0
		_phase_pill.position.x = get_viewport().get_visible_rect().size.x / 2 - _phase_pill.size.x / 2
		_phase.size = _phase_pill.size
		_phase_pill.pivot_offset = _phase_pill.size / 2
		_phase_pill.scale = Vector2(0.3, 0.3)
		_phase_pill.create_tween().tween_property(_phase_pill, "scale", Vector2.ONE, 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)


## Короны в плашке: новая корона загорается с прыжком.
func _update_crowns(side: String, count: int) -> void:
	if count == _shown_crowns[side]:
		return
	var icons: Array = _crown_icons[side]
	for i in icons.size():
		var on := i < count
		if on and not icons[i].filled:
			icons[i].scale = Vector2(2.0, 2.0)
			icons[i].create_tween().tween_property(icons[i], "scale", Vector2.ONE, 0.45).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		icons[i].filled = on
	_shown_crowns[side] = count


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
	# Подсказка видна, пока карта не выбрана: поднятая карта её закрыла бы.
	_hint.visible = index < 0


func _input(event: InputEvent) -> void:
	if _drag < 0:
		return
	if event is InputEventMouseMotion:
		var p: Vector2 = event.position
		if not _dragging and p.distance_to(_drag_start) > 8:
			_dragging = true
			_ghost.card = {}
			_ghost.show_card(_cards[_drag].card)
			_ghost.scale = Vector2(0.6, 0.6)
			_ghost.create_tween().tween_property(_ghost, "scale", Vector2(1.1, 1.1), 0.15).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
		if _dragging:
			var over := _over_field(p)
			_ghost.visible = not over
			_ghost.position = p - _ghost.size / 2 - Vector2(0, 30)
			_ghost_tilt = clampf(_ghost_tilt + event.relative.x * 0.004, -0.3, 0.3)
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
		_mana_shake = 1.0
		return false
	var grid: BattleGrid = battle.sim.grid
	var spot: SimPos = arena.placement.snap(grid, arena.screen_to_sim(p, true))
	if spot == null:
		return false
	battle.play_card(index, spot)
	_fly_card(_cards[index], p)
	_cards[index].set_meta("was_selected", false)
	_select(-1)
	return true


## Сыгранная карта улетает картинкой в точку поля, сжимаясь и тая.
func _fly_card(view: CardView, to: Vector2) -> void:
	var fly := TextureRect.new()
	fly.texture = view._art.texture
	fly.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	fly.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	fly.mouse_filter = Control.MOUSE_FILTER_IGNORE
	fly.size = view.size * 0.8
	fly.pivot_offset = fly.size / 2
	var from := _ghost.global_position if _ghost.visible else view.global_position
	fly.position = from + (view.size - fly.size) / 2
	add_child(fly)
	var t := fly.create_tween().set_parallel(true)
	t.tween_property(fly, "position", to - fly.size / 2, 0.22).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN)
	t.tween_property(fly, "scale", Vector2(0.15, 0.15), 0.22).set_ease(Tween.EASE_IN)
	t.tween_property(fly, "modulate:a", 0.0, 0.1).set_delay(0.14)
	t.chain().tween_callback(fly.queue_free)


# ---------- Сообщения ----------

## Объявление: лента въезжает слева, надпись подпрыгивает, потом лента уезжает вправо.
func _announce(text: String, color: Color) -> void:
	var vs: Vector2 = get_viewport().get_visible_rect().size
	var ribbon := SkinBox.new(color.lightened(0.2), color.darkened(0.45), 18.0)
	ribbon.rim = 6.0
	ribbon.rim_color = color.darkened(0.75)
	ribbon.border_color = Color(0.08, 0.03, 0.12, 0.85)
	ribbon.border = 3.0
	ribbon.gloss = 0.35
	ribbon.shadow = 0.5
	ribbon.size = Vector2(vs.x * 0.86, 100)
	var y := vs.y * 0.36
	ribbon.position = Vector2(-ribbon.size.x, y)
	add_child(ribbon)
	var l := _label(text, 58, Color.WHITE, color.darkened(0.7))
	l.add_theme_font_override("font", preload("res://ui/fonts/rubik_black.tres"))
	l.add_theme_constant_override("outline_size", 14)
	l.size = Vector2(ribbon.size.x, 94)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	l.pivot_offset = l.size / 2
	l.scale = Vector2(0.5, 0.5)
	ribbon.add_child(l)
	var center := (vs.x - ribbon.size.x) / 2
	var t := ribbon.create_tween()
	t.tween_property(ribbon, "position:x", center, 0.32).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	t.parallel().tween_property(l, "scale", Vector2.ONE, 0.4).set_delay(0.12).set_trans(Tween.TRANS_ELASTIC).set_ease(Tween.EASE_OUT)
	t.tween_interval(1.1)
	t.tween_property(ribbon, "position:x", vs.x + 20, 0.3).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_IN)
	t.tween_callback(ribbon.queue_free)


## Сыгранная ботом карта въезжает слева под шапкой, потом тает.
func _show_enemy_card(id: String) -> void:
	var v := CardView.new(true)
	v.custom_minimum_size = Vector2(70, 86)
	v.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var slot := Control.new()
	slot.custom_minimum_size = Vector2(70, 92)
	slot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	slot.add_child(v)
	v.size = Vector2(70, 86)
	_enemy_plays.add_child(slot)
	_enemy_plays.move_child(slot, 0)
	v.show_card(Cards.by_id(id))
	v.modulate = Color(1, 0.88, 0.88)
	v.position.x = -90
	while _enemy_plays.get_child_count() > 3:
		var last := _enemy_plays.get_child(_enemy_plays.get_child_count() - 1)
		_enemy_plays.remove_child(last)
		last.queue_free()
	var t := v.create_tween()
	t.tween_property(v, "position:x", 0.0, 0.3).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	t.tween_interval(1.6)
	t.tween_property(v, "modulate:a", 0.0, 0.4)
	t.tween_callback(slot.queue_free)


## Корона вылетает из павшей башни и летит к плашке победившей стороны.
func _on_tower_fallen(side: String, world: Vector3) -> void:
	var winner := "enemy" if side == "player" else "player"
	var start: Vector2 = arena.world_to_screen(world + Vector3(0, 3, 0))
	var badge: Control = _top.get_node("Badge_me" if winner == battle.local else "Badge_foe")
	var crown := CrownIcon.new()
	crown.filled = true
	crown.size = Vector2(64, 60)
	crown.pivot_offset = crown.size / 2
	crown.position = start - crown.size / 2
	crown.scale = Vector2(0.2, 0.2)
	add_child(crown)
	var slot: int = mini(2, _shown_crowns["me" if winner == battle.local else "foe"])
	var target := badge.position + Vector2(66 + slot * 34, 12) - (crown.size - Vector2(30, 28)) / 2
	var t := crown.create_tween()
	t.tween_property(crown, "scale", Vector2(1.5, 1.5), 0.35).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	t.parallel().tween_property(crown, "rotation", TAU, 0.5).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_OUT)
	t.tween_interval(0.2)
	t.set_parallel(true)
	t.tween_property(crown, "position", target, 0.6).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN_OUT)
	t.tween_property(crown, "scale", Vector2(30.0 / 64.0, 28.0 / 60.0), 0.6).set_trans(Tween.TRANS_CUBIC).set_ease(Tween.EASE_IN)
	t.set_parallel(false)
	t.tween_callback(sounds.play.bind("crown"))
	t.tween_callback(crown.queue_free)


# ---------- Итог ----------

## Лучи за картинкой победы: золотые клинья медленно вращаются.
class Rays extends Control:
	var color := Color(1, 0.86, 0.45, 0.5)

	func _process(delta: float) -> void:
		rotation += delta * 0.25

	func _draw() -> void:
		var c := size / 2
		var r := size.x * 0.5
		var tip := Color(color, 0.0)
		for i in 16:
			var a := TAU * i / 16.0
			var pts := PackedVector2Array([c, c + Vector2(cos(a - 0.09), sin(a - 0.09)) * r, c + Vector2(cos(a + 0.09), sin(a + 0.09)) * r])
			draw_polygon(pts, PackedColorArray([color, tip, tip]))


func _build_result() -> void:
	_result.mouse_filter = Control.MOUSE_FILTER_STOP
	_result.visible = false
	add_child(_result)
	var dim := ColorRect.new()
	dim.name = "Dim"
	dim.color = Color(0.05, 0.03, 0.08, 0.76)
	_result.add_child(dim)
	var rays := Rays.new()
	rays.name = "Rays"
	rays.size = Vector2(680, 680)
	rays.pivot_offset = rays.size / 2
	rays.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_result.add_child(rays)
	var box := VBoxContainer.new()
	box.name = "Box"
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_theme_constant_override("separation", 12)
	_result.add_child(box)
	var art := TextureRect.new()
	art.name = "Art"
	art.custom_minimum_size = Vector2(420, 300)
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	box.add_child(art)
	var title := _label("Победа", 64, Color("#ffd45c"), Color("#4a2a00"))
	title.add_theme_font_override("font", preload("res://ui/fonts/rubik_black.tres"))
	title.add_theme_constant_override("outline_size", 16)
	title.name = "Title"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(title)
	var crowns := HBoxContainer.new()
	crowns.name = "Crowns"
	crowns.alignment = BoxContainer.ALIGNMENT_CENTER
	crowns.add_theme_constant_override("separation", 14)
	for i in 3:
		var c := CrownIcon.new()
		c.custom_minimum_size = Vector2(56, 52)
		c.pivot_offset = Vector2(28, 26)
		crowns.add_child(c)
	box.add_child(crowns)
	var score := _label("", 28, Color.WHITE)
	score.name = "Score"
	score.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(score)
	var again := Control.new()
	again.name = "Again"
	again.custom_minimum_size = Vector2(270, 78)
	again.size = again.custom_minimum_size
	again.pivot_offset = again.size / 2
	again.mouse_filter = Control.MOUSE_FILTER_STOP
	var face := SkinBox.new(Color("#7fb2ff"), Color("#2c5ed0"), 20.0)
	face.rim = 7.0
	face.rim_color = Color("#173a8a")
	face.border = 3.0
	face.border_color = Color(0.05, 0.08, 0.2, 0.9)
	face.gloss = 0.4
	face.shadow = 0.5
	face.set_anchors_preset(Control.PRESET_FULL_RECT)
	again.add_child(face)
	var word := _label("Ещё раз", 32, Color.WHITE, Color("#10275e"))
	word.add_theme_font_override("font", preload("res://ui/fonts/rubik_black.tres"))
	word.add_theme_constant_override("outline_size", 10)
	word.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	word.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	word.set_anchors_preset(Control.PRESET_FULL_RECT)
	word.offset_bottom = -7
	again.add_child(word)
	again.gui_input.connect(func(e: InputEvent):
		if e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT:
			if e.pressed:
				again.scale = Vector2(0.92, 0.92)
			else:
				again.scale = Vector2.ONE
				sounds.play("button")
				battle.restart())
	var row := CenterContainer.new()
	row.add_child(again)
	box.add_child(row)


## Итог: затемнение, вращающиеся лучи, картинка с прыжком, заголовок, короны по одной,
## кнопка «дышит».
func _show_result(m: MatchState) -> void:
	_select(-1)
	var mine := "draw" if m.result == "draw" else ("win" if m.result == battle.local else "loss")
	sounds.music(false)
	sounds.play("defeat" if mine == "loss" else "victory")
	var box: VBoxContainer = _result.get_node("Box")
	var art: TextureRect = box.get_node("Art")
	art.texture = load("res://assets/ui/%s.webp" % ("defeat" if mine == "loss" else "victory"))
	var title: Label = box.get_node("Title")
	title.text = {"win": "Победа", "loss": "Поражение", "draw": "Ничья"}[mine]
	title.add_theme_color_override("font_color", Color("#ffd45c") if mine != "loss" else Color("#d8d2e6"))
	var foe := "enemy" if battle.local == "player" else "player"
	(box.get_node("Score") as Label).text = "Вы %d : %d Бот" % [m.crowns[battle.local], m.crowns[foe]]
	var vs: Vector2 = get_viewport().get_visible_rect().size
	box.position = Vector2((vs.x - 440) / 2, vs.y * 0.12)
	box.size = Vector2(440, 0)
	var rays: Control = _result.get_node("Rays")
	rays.visible = mine == "win"
	rays.position = Vector2(vs.x / 2, box.position.y + 150) - rays.size / 2
	_result.visible = true
	_result.modulate.a = 0
	var t := create_tween()
	t.tween_interval(1.2)
	t.tween_property(_result, "modulate:a", 1.0, 0.35)
	art.pivot_offset = art.custom_minimum_size / 2
	art.scale = Vector2(0.5, 0.5)
	t.tween_property(art, "scale", Vector2.ONE, 0.45).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	title.pivot_offset = Vector2(220, 40)
	title.scale = Vector2(2.0, 2.0)
	title.modulate.a = 0
	t.parallel().tween_property(title, "scale", Vector2.ONE, 0.35).set_delay(0.15).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	t.parallel().tween_property(title, "modulate:a", 1.0, 0.15).set_delay(0.15)
	var icons := box.get_node("Crowns").get_children()
	for i in icons.size():
		icons[i].filled = false
		icons[i].scale = Vector2.ONE
	for i in mini(3, m.crowns[battle.local]):
		var icon: CrownIcon = icons[i]
		t.tween_callback(func():
			icon.filled = true
			icon.scale = Vector2(1.8, 1.8))
		t.tween_property(icon, "scale", Vector2.ONE, 0.25).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	var again: Control = box.get_child(box.get_child_count() - 1).get_child(0)
	var breathe := again.create_tween().set_loops()
	breathe.tween_property(again, "scale", Vector2(1.05, 1.05), 0.6).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	breathe.tween_property(again, "scale", Vector2.ONE, 0.6).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	_result.set_meta("breathe", breathe)
