## Замер кадра: сколько миллисекунд видеокарта и процессор тратят на отрисовку боя.
##   RS_WATCH=1 RS_SEED=0 RS_SKIP=2600 godot --path godot --resolution 720x1280 -s tests/perf.gd
extends SceneTree


func _init() -> void:
	var main: Node = load("res://main.tscn").instantiate()
	root.add_child(main)
	var vp := root.get_viewport_rid()
	RenderingServer.viewport_set_measure_render_time(vp, true)
	for i in 60:
		await process_frame
	var gpu := 0.0
	var cpu := 0.0
	var n := 240
	for i in n:
		await process_frame
		gpu += RenderingServer.viewport_get_measured_render_time_gpu(vp)
		cpu += RenderingServer.viewport_get_measured_render_time_cpu(vp) + RenderingServer.get_frame_setup_time_cpu()
	print("кадр: видеокарта %.2f мс, процессор (отрисовка) %.2f мс, окно %s" % [gpu / n, cpu / n, root.size])
	quit()
