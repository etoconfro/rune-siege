## Проверка обводки: боец за один кадр переносится на 4 клетки. Контур должен
## оказаться на новом месте, а не остаться на старом.
##   OLD_MSAA=1 — как было до исправления (MSAA 2×), для снимка «до».
extends SceneTree


func _init() -> void:
	var out := OS.get_environment("SHOTS")
	DisplayServer.window_set_size(Vector2i(720, 1280))
	await process_frame
	var arena: Node3D = load("res://render/arena.gd").new()
	root.add_child(arena)
	await process_frame
	if OS.get_environment("OLD_MSAA") == "1":
		root.msaa_3d = Viewport.MSAA_2X
		root.scaling_3d_scale = 1.0
	var f := Fighter.new()
	f.kind = "unit"
	f.id = 1
	f.side = "player"
	f.card = Cards.by_id("rune-guard")
	f.max_hp = 100
	f.hp = 100
	f.speed = 1.0
	f.pos = SimPos.new(-2.0, -6.0)
	var a := UnitActor.new()
	root.add_child(a)
	a.setup(f)
	for n in 40:
		a.sync(f, ArenaGrid.sim_to_world(f.pos), false, ArenaGrid.sim_to_world(f.pos) + Vector3(0, 0, -3), 1.0 / 60.0, 100)
		await process_frame
	f.pos = SimPos.new(2.0, -6.0)
	a.sync(f, ArenaGrid.sim_to_world(f.pos), false, ArenaGrid.sim_to_world(f.pos) + Vector3(0, 0, -3), 1.0 / 60.0, 100)
	await process_frame
	RenderingServer.force_draw(false)
	var im := root.get_texture().get_image()
	var c := im.get_size() / 2
	im.get_region(Rect2i(c.x - 300, c.y - 80, 600, 380)).save_png(out)
	quit()
