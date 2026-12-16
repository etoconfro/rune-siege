## Витрина графики: бойцы обеих сторон крупным планом (стоят, идут, бьют), башни и
## обелиск, общий вид боя. Нужна, чтобы оценивать модели и анимации без игры.
##   SHOTS=/папка godot --path godot -s tests/showcase.gd
## Сохраняет в SHOTS: units-idle.png, units-walk.png, units-attack.png, towers.png,
## battle.png, прицелы place-*, появление arrival-*, поворот turn, полёт fire, взрыв blast и blast-late
## и общий лист showcase.png. Запуск через pnpm godot:showcase.
extends SceneTree

const UNITS := ["rune-guard", "crossbowman", "stone-golem", "rat-pack", "griffin"]

var arena: Node3D
var out: String


func _init() -> void:
	# godot:sync пересоздаёт assets вместе с удалением файлов .import.
	if not FileAccess.file_exists("res://assets/models/units/knight.glb.import"):
		var args := ["--headless", "--path", ProjectSettings.globalize_path("res://"), "--import"]
		if OS.execute(OS.get_executable_path(), args) != 0:
			push_error("Не удалось подготовить модели для витрины")
			quit(1)
			return
	out = OS.get_environment("SHOTS")
	if out == "":
		out = ProjectSettings.globalize_path("res://build/showcase")
	DirAccess.make_dir_recursive_absolute(out)
	# Бойцы и башни — в широком окне, общий вид боя — в высоком, как на телефоне.
	DisplayServer.window_set_size(Vector2i(1600, 900))
	await process_frame
	arena = load("res://render/arena.gd").new()
	arena.name = "Arena"
	root.add_child(arena)
	await process_frame
	arena.sync_towers(Simulation.new(0))
	var shots: Array[String] = []
	for pose in ["idle", "walk", "attack"]:
		shots.append(await _units(pose))
	shots.append(await _towers())
	var grid := BattleGrid.new()
	_camera(Vector3(0, 0, 1.8), 11.0)
	for id in ["rune-guard", "fire-rune", "rune-obelisk"]:
		arena.placement.select(Cards.by_id(id), "player")
		arena.placement.hover(grid, SimPos.new(-1.5, -3.5))
		for frame in 4:
			await process_frame
		await _save("place-%s.png" % id)
	arena.placement.select({}, "player")
	await _turn()
	await _arrival()
	await _fire()
	arena.queue_free()
	await process_frame
	shots.append(await _battle())
	_sheet(shots)
	print("Витрина сохранена: ", out)
	quit()


func _camera(center: Vector3, size: float) -> void:
	var cam: Camera3D = arena._camera
	cam.size = size
	cam.v_offset = 0
	cam.h_offset = 0
	var back := Vector3(0, sin(deg_to_rad(60.0)), cos(deg_to_rad(60.0))) * 40.0
	cam.position = center + back


func _save(name: String) -> String:
	# Даже у закрытого другим окном приложения нужен свежий кадр.
	await process_frame
	RenderingServer.force_draw(false)
	var path := out.path_join(name)
	root.get_texture().get_image().save_png(path)
	return path


## Ряд бойцов игрока (спереди) и противника (сзади) на своей половине поля.
func _units(pose: String) -> String:
	seed(824)
	var actors: Array = []
	var fighters: Array = []
	# Середина своей половины поля, где нет башен: противник дальше, игрок ближе к камере.
	for row in [["player", 6.4], ["enemy", 3.0]]:
		for i in UNITS.size():
			var id: String = UNITS[i]
			var count := 3 if id == "rat-pack" else 1
			for k in count:
				var f := Fighter.new()
				f.kind = "unit"
				f.id = actors.size() + 1
				f.side = row[0]
				f.card = Cards.by_id(id)
				f.max_hp = 100
				f.hp = 63 if pose == "attack" else 100
				f.speed = f.card["unit"]["speed"]
				f.member = k
				f.pos = SimPos.new(-7.2 + i * 3.6 + ((k - 1) * 0.84 if count > 1 else 0.0), -(row[1] + (k % 2) * 0.5))
				var a := UnitActor.new()
				root.add_child(a)
				a.setup(f)
				actors.append(a)
				fighters.append(f)
	_camera(Vector3(0, 0.9, 4.3), 10.5)
	var frames := 75
	for n in frames:
		for i in actors.size():
			var f: Fighter = fighters[i]
			var world := ArenaGrid.sim_to_world(f.pos)
			# Смотрят друг на друга: игрок вверх по полю, противник вниз.
			var face := world + Vector3(0, 0, -3 if f.side == "player" else 3)
			if pose == "attack" and n == frames - 14:
				f.ready_at += 1
			actors[i].sync(f, world, pose == "walk", face, 1.0 / 60.0, 100)
		await process_frame
	var path := await _save("units-%s.png" % pose)
	for a in actors:
		a.queue_free()
	return path


func _towers() -> String:
	var sim := Simulation.new(0)
	sim.towers[1].hp *= 0.65
	arena.sync_towers(sim)
	_camera(Vector3(0, 2.0, 11.5), 12.0)
	for n in 30:
		await process_frame
	return await _save("towers.png")


func _battle() -> String:
	DisplayServer.window_set_size(Vector2i(720, 1280))
	await process_frame
	var main: Node = load("res://main.tscn").instantiate()
	root.add_child(main)
	for n in 60:
		await process_frame
	var path := await _save("battle.png")
	main.queue_free()
	await process_frame
	return path


## Все снимки на одном листе: широкие по два в ряд, общий вид боя — справа во всю высоту.
func _sheet(paths: Array[String]) -> void:
	var wide: Array[Image] = []
	for p in paths.slice(0, paths.size() - 1):
		var im := Image.load_from_file(p)
		im.resize(800, 450, Image.INTERPOLATE_LANCZOS)
		im.convert(Image.FORMAT_RGBA8)
		wide.append(im)
	var tall := Image.load_from_file(paths[-1])
	tall.resize(506, 900, Image.INTERPOLATE_LANCZOS)
	tall.convert(Image.FORMAT_RGBA8)
	var sheet := Image.create(1600 + 506, 900, false, Image.FORMAT_RGBA8)
	sheet.fill(Color("#1d1726"))
	for i in wide.size():
		sheet.blit_rect(wide[i], Rect2i(0, 0, 800, 450), Vector2i((i % 2) * 800, (i / 2) * 450))
	sheet.blit_rect(tall, Rect2i(0, 0, 506, 900), Vector2i(1600, 0))
	sheet.save_png(out.path_join("showcase.png"))


func _fire() -> void:
	var pos := Vector3(1, 0, 5)
	_camera(Vector3(0, 2.7, 5), 9.1)
	var radius: float = Cards.by_id("fire-rune")["spell"]["radius"]
	var rune := Fx.rune_target(radius, Color("#4f8cff"))
	arena.add_child(rune)
	rune.position = pos
	for frame in 45:
		Fx.update_rune(rune, frame / 60.0)
		await process_frame
	await _save("fire.png")
	rune.queue_free()
	Fx.explosion(arena, pos, radius)
	await create_timer(0.17).timeout
	await _save("blast.png")
	await create_timer(0.35).timeout
	await _save("blast-late.png")


func _arrival() -> void:
	_camera(Vector3(0, 1.4, 5), 5.5)
	var stage := Node3D.new()
	arena.add_child(stage)
	var f := Fighter.unit(Cards.by_id("rune-guard"), 1, "enemy", 0, SimPos.new(0, -5))
	f.deploy_ticks = SimCore.TICK_RATE
	f.deploy_until = f.deploy_ticks
	var actor := UnitActor.new()
	stage.add_child(actor)
	actor.setup(f)
	var world := ArenaGrid.sim_to_world(f.pos)
	for frame in 16:
		actor.sync(f, world, false, world, 1.0 / 60, frame / 3, (frame % 3) / 3.0)
		await process_frame
		if frame == 4 or frame == 15:
			await _save("arrival-%d.png" % frame)
	stage.queue_free()


func _turn() -> void:
	var battle := preload("res://render/battle_view.gd")
	var start := Vector3(0,0,5)
	for step in [Vector3.ZERO, Vector3.LEFT, Vector3.RIGHT, Vector3.BACK]:
		assert(battle.interpolate_step(start, Vector3.RIGHT, step, 0.0) == start)
		assert(battle.interpolate_step(start, Vector3.RIGHT, step, 1.0) == start + step)
	assert(battle.interpolate_step(start, Vector3.RIGHT, Vector3.ZERO, 0.5) == start)
	_camera(Vector3(0, 1, 5), 4.0)
	var f := Fighter.unit(Cards.by_id("rune-guard"), 1, "enemy", 0, SimPos.new(0, -5))
	var actor := UnitActor.new()
	arena.add_child(actor)
	actor.setup(f)
	for i in 30:
		var world := ArenaGrid.sim_to_world(f.pos)
		var dir := Vector3.BACK if i < 24 else Vector3.RIGHT
		actor.sync(f, world, true, world + dir, 1.0 / 60, 100)
		await process_frame
	await _save("turn.png")
	actor.queue_free()
