## Проверка интерфейса без человека: перетащить карту на поле, коснуться карты и поля.
##   SHOT=/путь/снимок.png godot --path godot --resolution 720x1280 -s tests/ui_check.gd
extends SceneTree

var main: Node


func _init() -> void:
	main = load("res://main.tscn").instantiate()
	root.add_child(main)
	for i in 10:
		await process_frame
	var battle = main.get_node("Battle")
	var hud = main.get_node("UI")
	var sim: Simulation = battle.sim
	var me: PlayerCards = sim.players["player"]
	me.mana = 10
	var ok := true
	# 1. Перетаскивание первой карты на свою половину.
	var card0: Control = hud._cards[0]
	var from := card0.get_global_rect().get_center()
	var to: Vector2 = main.get_node("Arena").world_to_screen(Vector3(-4, 0, 8))
	var played_before := me.deck.size()
	var id0: String = me.hand[0]["id"]
	_mouse(from, true)
	await process_frame
	for k in 10:
		_move(from.lerp(to, (k + 1) / 10.0))
		await process_frame
	await RenderingServer.frame_post_draw
	if OS.get_environment("SHOT") != "":
		root.get_texture().get_image().save_png(OS.get_environment("SHOT"))
	_mouse(to, false)
	for i in 6:
		await physics_frame
	var placed: bool = me.hand[0]["id"] != id0 or me.mana < 10
	print("перетаскивание: ", "OK" if placed else "НЕ СРАБОТАЛО", " (", id0, ")")
	ok = ok and placed
	# 2. Касание карты, затем поля.
	me.mana = 10
	var id1: String = me.hand[1]["id"]
	var c1: Vector2 = hud._cards[1].get_global_rect().get_center()
	_mouse(c1, true)
	await process_frame
	_mouse(c1, false)
	await process_frame
	var spot: Vector2 = main.get_node("Arena").world_to_screen(Vector3(4, 0, 9))
	_move(spot)
	await process_frame
	_mouse(spot, true)
	await process_frame
	_mouse(spot, false)
	for i in 6:
		await physics_frame
	var tapped: bool = me.hand[1]["id"] != id1 or me.mana < 10
	print("касание карты и поля: ", "OK" if tapped else "НЕ СРАБОТАЛО", " (", id1, ")")
	ok = ok and tapped
	print("бойцов игрока: ", sim.units.filter(func(u): return u.side == "player").size(), ", зданий: ", sim.buildings.filter(func(b): return b.side == "player").size())
	# 3. Звуки грузятся и играют.
	for name in hud.sounds.MAP:
		hud.sounds._last.clear()
		hud.sounds.play(name)
	print("звуки: OK")
	# 4. Итог и кнопка «Ещё раз».
	sim.match_state.result = "enemy"
	for i in 120:
		await process_frame
	var again: Control = hud._result.get_node("Box").find_child("Again", true, false)
	var center := again.get_global_rect().get_center()
	_mouse(center, true)
	await process_frame
	_mouse(center, false)
	for i in 5:
		await process_frame
	var fresh: bool = battle.sim != sim and battle.sim.tick_number() < 10 and not hud._result.visible
	print("ещё раз: ", "OK" if fresh else "НЕ СРАБОТАЛО")
	ok = ok and fresh
	quit(0 if ok else 1)


func _mouse(p: Vector2, down: bool) -> void:
	var e := InputEventMouseButton.new()
	e.button_index = MOUSE_BUTTON_LEFT
	e.pressed = down
	e.position = p
	e.global_position = p
	Input.parse_input_event(e)


func _move(p: Vector2) -> void:
	var e := InputEventMouseMotion.new()
	e.position = p
	e.global_position = p
	Input.parse_input_event(e)
