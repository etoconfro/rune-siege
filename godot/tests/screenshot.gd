## Снимок экрана для проверки:
##   RS_SEED=0 RS_SKIP=3000 FRAMES=30 SHOT=/путь/снимок.png godot --path godot --resolution 900x1600 -s tests/screenshot.gd
## RS_SKIP — сколько тиков промотать, FRAMES — сколько кадров подождать.
extends SceneTree
func _init():
	var s = load("res://main.tscn").instantiate()
	root.add_child(s)
	var frames = int(OS.get_environment("FRAMES"))
	for i in frames: await process_frame
	await RenderingServer.frame_post_draw
	root.get_texture().get_image().save_png(OS.get_environment("SHOT"))
	quit()
