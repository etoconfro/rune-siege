## Галерея атак: каждый боец, башня, обелиск и огненная руна бьют цель, а камера снимает
## крупно четыре момента первой атаки (замах, полёт, попадание, след) по времени.
##   SHOTS=/папка godot --path godot --resolution 720x1280 -s tests/attacks.gd
## Сохраняет <случай>-1..4.png и общий лист attacks.png. ONLY=guard,mage — только эти случаи.
extends SceneTree

## [имя, кто атакует (id карты, "tower" или "spell"), где, цель врага, где цель]
const CASES := [
	["guard", "rune-guard", Vector2(-4.5, -2.0), "stone-golem", Vector2(-4.5, 2.5)],
	["crossbow", "crossbowman", Vector2(-4.5, -3.0), "stone-golem", Vector2(-4.5, 2.5)],
	["golem", "stone-golem", Vector2(-4.5, -2.0), "rune-guard", Vector2(-4.5, 2.5)],
	["rats", "rat-pack", Vector2(-4.5, -2.0), "rune-guard", Vector2(-4.5, 2.5)],
	["griffin", "griffin", Vector2(-4.5, -2.0), "crossbowman", Vector2(-4.5, 3.0)],
	["mage", "fire-mage", Vector2(-4.5, -3.0), "rat-pack", Vector2(-4.5, 3.0)],
	["obelisk", "rune-obelisk", Vector2(-4.5, -4.5), "rune-guard", Vector2(-4.5, 2.5)],
	["tower", "tower", Vector2.ZERO, "rune-guard", Vector2(-4.5, 1.5)],
	["spell", "fire-rune", Vector2(-4.5, 4.0), "rat-pack", Vector2(-4.5, 4.0)],
]
## Через сколько секунд после начала атаки снимать.
const FRAMES := [0.1, 0.24, 0.36, 0.55]

var out: String
var main: Node
var battle
var cam: Camera3D


func _init() -> void:
	out = OS.get_environment("SHOTS")
	if out == "":
		out = ProjectSettings.globalize_path("res://build/attacks")
	DirAccess.make_dir_recursive_absolute(out)
	main = load("res://main.tscn").instantiate()
	root.add_child(main)
	for i in 5:
		await process_frame
	battle = main.get_node("Battle")
	cam = main.get_node("Arena")._camera
	var only := OS.get_environment("ONLY").split(",", false)
	var rows := []
	for c in CASES:
		if only.is_empty() or c[0] in only:
			rows.append([c[0], await _case(c)])
	_sheet(rows)
	print("Галерея атак сохранена: ", out)
	quit()


func _case(c: Array) -> Array:
	battle.restart()
	battle.bots = []
	await process_frame
	var sim: Simulation = battle.sim
	var home: Vector3 = cam.position
	if c[1] != "tower" and c[1] != "fire-rune":
		_play("player", c[1], c[2])
	_play("enemy", c[3], c[4])
	if c[1] == "fire-rune":
		for i in 50:
			await process_frame
		_play("player", "fire-rune", c[2])
	var files := []
	for i in 2400:
		await process_frame
		var focus = _attack_focus(sim, c[1])
		if focus == null:
			continue
		_aim(focus)
		var start := Time.get_ticks_msec()
		for f in FRAMES.size():
			while Time.get_ticks_msec() - start < FRAMES[f] * 1000.0:
				await process_frame
			var file := "%s-%d.png" % [c[0], f + 1]
			_crop(focus).save_png(out.path_join(file))
			files.append(out.path_join(file))
		break
	cam.position = home
	main.get_node("Arena")._fit_camera()
	if files.is_empty():
		push_error("Нет атаки в случае " + c[0])
	return files


func _play(side: String, id: String, at: Vector2) -> void:
	var hand: Array = battle.sim.players[side].hand
	hand[0] = Cards.by_id(id)
	battle.sim.players[side].mana = 10
	battle._pending.append({"tick": battle.sim.tick_number(), "side": side, "hand_index": 0, "pos": SimPos.new(at.x, at.y)})


## Середина между атакующим и целью в мире, если в этом тике началась нужная атака.
func _attack_focus(sim: Simulation, who: String):
	if who == "fire-rune":
		for s in sim.spells:
			var left: int = s["detonate_at"] - sim.tick_number()
			if left == 8:
				return ArenaGrid.sim_to_world(s["pos"])
		return null
	for e in sim.events:
		if e["type"] != "shot" and e["type"] != "melee":
			continue
		var src: Fighter = e["shot"]["source"] if e["type"] == "shot" else e["source"]
		var tgt: Fighter = e["shot"]["target"] if e["type"] == "shot" else e["target"]
		if src.side != "player":
			continue
		var ok: bool = (who == "tower" and src.kind == "tower") or (who == "rune-obelisk" and src.kind == "building") \
				or (src.kind == "unit" and src.card["id"] == who)
		if ok:
			return (ArenaGrid.sim_to_world(src.pos) + ArenaGrid.sim_to_world(tgt.pos)) / 2.0
	return null


func _aim(focus: Vector3) -> void:
	cam.size = 7.0
	cam.v_offset = 0.0
	var forward := -cam.global_basis.z
	cam.global_position = focus - forward * 40.0


## Квадрат вокруг точки боя на экране (камера арены сдвинута под интерфейс).
func _crop(focus: Vector3) -> Image:
	var img := root.get_texture().get_image()
	var side := mini(img.get_width(), img.get_height())
	var at: Vector2 = main.get_node("Arena").world_to_screen(focus)
	var x := clampi(int(at.x) - side / 2, 0, img.get_width() - side)
	var y := clampi(int(at.y) - side / 2, 0, img.get_height() - side)
	return img.get_region(Rect2i(x, y, side, side))


func _sheet(rows: Array) -> void:
	var cell := 260
	var sheet := Image.create(cell * FRAMES.size(), cell * rows.size(), false, Image.FORMAT_RGB8)
	sheet.fill(Color("#181320"))
	for r in rows.size():
		var files: Array = rows[r][1]
		for i in files.size():
			var img := Image.load_from_file(files[i])
			img.resize(cell - 4, cell - 4, Image.INTERPOLATE_LANCZOS)
			sheet.blit_rect(img, Rect2i(Vector2i.ZERO, img.get_size()), Vector2i(i * cell + 2, r * cell + 2))
	sheet.save_png(out.path_join("attacks.png"))
