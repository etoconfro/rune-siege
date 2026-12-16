## Арена: поле, мосты, башни с полосками здоровья, руины, обелиски и камера 60°.
## Бой показывает battle_view.gd.
extends Node3D

const TILT_DEG := 60.0
const MODELS := "res://assets/models/"
const SIDE_COLOR := {"player": Color("#3f7dff"), "enemy": Color("#ff4b3a")}

var _camera: Camera3D
## Сколько пикселей экрана сверху и снизу занимает интерфейс: поле вписываем между ними.
var inset_top := 0.0
var inset_bottom := 0.0
var placement := PlacementView.new()
var _towers: Array = []
var _bar_shader: Shader = preload("res://render/bar.gdshader")
var _ruins_scene: PackedScene
var _obelisk_scene: PackedScene


func _ready() -> void:
	_ruins_scene = load(MODELS + "buildings/neutral/building_destroyed.gltf")
	_obelisk_scene = load(MODELS + "buildings/neutral/statue_obelisk.glb")
	_build_light()
	_build_ground()
	_build_bridges()
	_build_decor()
	_build_towers()
	add_child(placement)
	_camera = Camera3D.new()
	_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	_camera.rotation_degrees = Vector3(-TILT_DEG, 0, 0)
	_camera.position = Vector3(0, 40 * sin(deg_to_rad(TILT_DEG)), 40 * cos(deg_to_rad(TILT_DEG)) - 0.4)
	_camera.far = 200
	add_child(_camera)
	get_viewport().size_changed.connect(_fit_camera)
	_fit_camera()


## Кадр под экран: поле целиком между шапкой и рукой карт, с небольшим запасом
## (как fitCamera в браузере). Ортографическая камера: size — видимая высота мира.
func _fit_camera() -> void:
	var size := get_viewport().get_visible_rect().size
	var free: float = maxf(0.3, 1.0 - (inset_top + inset_bottom) / maxf(size.y, 1.0))
	var aspect: float = size.x / maxf(size.y, 1.0)
	var need_h: float = ArenaGrid.HEIGHT * sin(deg_to_rad(TILT_DEG)) + 2.2
	var need_w: float = ArenaGrid.WIDTH + 0.6
	_camera.keep_aspect = Camera3D.KEEP_HEIGHT
	_camera.size = maxf(need_h / free, need_w / aspect)
	# Сдвигаем кадр так, чтобы центр поля пришёлся на середину свободной полосы.
	var shift := (inset_bottom - inset_top) / maxf(size.y, 1.0) / 2.0
	_camera.v_offset = -shift * _camera.size + 0.55


func set_insets(top: float, bottom: float) -> void:
	inset_top = top
	inset_bottom = bottom
	if _camera:
		_fit_camera()


## Точка экрана → точка симуляции на земле. clamp — прижать к краю поля.
## null — луч не попал в землю или (без clamp) мимо поля.
func screen_to_sim(screen: Vector2, clamp := false) -> SimPos:
	var origin := _camera.project_ray_origin(screen)
	var dir := _camera.project_ray_normal(screen)
	if absf(dir.y) < 1e-6:
		return null
	var t := -origin.y / dir.y
	var hit := origin + dir * t
	var hx := ArenaGrid.WIDTH / 2.0 - 0.01
	var hz := ArenaGrid.HEIGHT / 2.0 - 0.01
	if clamp:
		hit.x = clampf(hit.x, -hx, hx)
		hit.z = clampf(hit.z, -hz, hz)
	elif absf(hit.x) > hx + 0.01 or absf(hit.z) > hz + 0.01:
		return null
	return SimPos.new(hit.x, -hit.z)


## Точка мира → экран (для короны, летящей к счёту).
func world_to_screen(world: Vector3) -> Vector2:
	return _camera.unproject_position(world)


func _build_light() -> void:
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color("#3c6e33")
	env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color = Color("#d6e6ff")
	env.environment.ambient_light_energy = 0.65
	env.environment.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.environment.tonemap_exposure = 1.1
	add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-58, -30, 0)
	sun.light_energy = 1.35
	sun.light_color = Color("#fff1d6")
	sun.shadow_enabled = true
	sun.shadow_blur = 1.5
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 70
	add_child(sun)


func _build_ground() -> void:
	var plane := MeshInstance3D.new()
	var mesh := PlaneMesh.new()
	mesh.size = Vector2(60, 70)
	plane.mesh = mesh
	var m := ShaderMaterial.new()
	m.shader = preload("res://render/ground.gdshader")
	plane.material_override = m
	add_child(plane)


func _build_bridges() -> void:
	var wood := _mat(Color("#b9874f"))
	var dark := _mat(Color("#7a5532"))
	for lane_x in [-5.0, 5.0]:
		var deck := MeshInstance3D.new()
		var b := BoxMesh.new()
		b.size = Vector3(2.0, 0.16, 2.9)
		deck.mesh = b
		deck.material_override = wood
		deck.position = Vector3(lane_x, 0.08, 0)
		add_child(deck)
		for i in 7:
			var plank := MeshInstance3D.new()
			var pb := BoxMesh.new()
			pb.size = Vector3(2.02, 0.03, 0.06)
			plank.mesh = pb
			plank.material_override = dark
			plank.position = Vector3(lane_x, 0.17, -1.35 + i * 0.45)
			add_child(plank)
		for side_x in [-1.0, 1.0]:
			var rail := MeshInstance3D.new()
			var rb := BoxMesh.new()
			rb.size = Vector3(0.12, 0.3, 2.9)
			rail.mesh = rb
			rail.material_override = dark
			rail.position = Vector3(lane_x + side_x * 0.98, 0.3, 0)
			add_child(rail)


## Деревья и холмы за краем поля, чтобы края кадра не были пустыми.
func _build_decor() -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = 7
	var tree_a: PackedScene = load(MODELS + "decor/nature/tree_single_A.gltf")
	var tree_b: PackedScene = load(MODELS + "decor/nature/tree_single_B.gltf")
	for i in 70:
		var left := i % 2 == 0
		var x := (-10.0 - rng.randf() * 4.0) if left else (10.0 + rng.randf() * 4.0)
		var z := rng.randf_range(-19.0, 19.0)
		var t: Node3D = (tree_a if rng.randf() < 0.6 else tree_b).instantiate()
		t.scale = Vector3.ONE * rng.randf_range(1.6, 2.4)
		t.rotation.y = rng.randf() * TAU
		t.position = Vector3(x, 0, z)
		add_child(t)
	for z in [-18.5, 18.5]:
		for i in 12:
			var t: Node3D = tree_a.instantiate()
			t.scale = Vector3.ONE * rng.randf_range(1.6, 2.2)
			t.position = Vector3(-10.5 + i * 1.9 + rng.randf(), 0, z + rng.randf_range(-0.8, 0.8))
			add_child(t)


func _build_towers() -> void:
	for slot in ArenaGrid.all_towers():
		var color := "blue" if slot["side"] == "player" else "red"
		var area: Rect2i = slot["area"]
		var king: bool = slot["kind"] == "king"
		var root := Node3D.new()
		root.position = ArenaGrid.sim_to_world(ArenaGrid.rect_center(area))
		add_child(root)
		var plate := MeshInstance3D.new()
		var pm := BoxMesh.new()
		pm.size = Vector3(area.size.x - 0.05, 0.14, area.size.y - 0.05)
		plate.mesh = pm
		plate.material_override = _mat(Color("#bdb5a2"))
		plate.position.y = 0.05
		root.add_child(plate)
		var file := "building_castle_%s.gltf" if king else "building_tower_A_%s.gltf"
		var model: Node3D = load(MODELS + "buildings/" + color + "/" + file % color).instantiate()
		var s := area.size.x * (0.52 if king else 0.62)
		model.scale = Vector3.ONE * s
		model.position.y = 0.12
		if slot["side"] == "enemy":
			model.rotation_degrees.y = 180
		root.add_child(model)
		var ruins: Node3D = _ruins_scene.instantiate()
		ruins.scale = Vector3.ONE * area.size.x * 0.5
		ruins.position.y = 0.12
		ruins.visible = false
		root.add_child(ruins)
		var label := Label3D.new()
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.no_depth_test = true
		label.font_size = 64
		label.pixel_size = 0.011
		label.outline_size = 14
		label.modulate = Color.WHITE
		label.outline_modulate = SIDE_COLOR[slot["side"]].darkened(0.45)
		label.position.y = 6.62 if king else 5.67
		label.render_priority = 11
		label.outline_render_priority = 10
		root.add_child(label)
		var bar := _make_bar(2.0 if king else 1.6, 0.22, SIDE_COLOR[slot["side"]])
		bar.position.y = label.position.y - 0.62
		root.add_child(bar)
		_towers.append({"root": root, "model": model, "ruins": ruins, "label": label, "bar": bar, "fallen": false})


func _make_bar(w: float, h: float, tint: Color) -> MeshInstance3D:
	var bar := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(w, h)
	bar.mesh = q
	var m := ShaderMaterial.new()
	m.shader = _bar_shader
	m.render_priority = 10
	bar.material_override = m
	bar.set_instance_shader_parameter("tint", tint.lightened(0.15))
	bar.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return bar


func reset_towers() -> void:
	for t in _towers:
		t["model"].visible = true
		t["ruins"].visible = false
		t["label"].visible = true
		t["bar"].visible = true
		t["fallen"] = false


## Здоровье и разрушение башен. Порядок тот же, что в ArenaGrid.all_towers().
func sync_towers(sim: Simulation) -> void:
	for i in _towers.size():
		var view: Dictionary = _towers[i]
		var tower: Fighter = sim.towers[i]
		var up := tower.hp > 0
		if not up and not view["fallen"]:
			view["fallen"] = true
			var battle := get_parent().get_node("Battle")
			Fx.dust(battle, view["root"].position, 2.0)
			battle.sound.emit("tower")
			battle.tower_fallen.emit(tower.side, view["root"].position)
		view["model"].visible = up
		view["ruins"].visible = not up
		view["label"].visible = up
		view["bar"].visible = up
		view["label"].text = str(int(tower.hp))
		view["bar"].set_instance_shader_parameter("fill", tower.hp / tower.max_hp)


## Обелиск: модель на площадке 2×2 и полоска здоровья (тает со временем жизни).
func make_obelisk(b: Fighter) -> Node3D:
	var root := Node3D.new()
	root.position = ArenaGrid.sim_to_world(b.pos)
	var plate := MeshInstance3D.new()
	var pm := BoxMesh.new()
	pm.size = Vector3(b.area.size.x - 0.1, 0.12, b.area.size.y - 0.1)
	plate.mesh = pm
	plate.material_override = _mat(Color("#a9a08c"))
	plate.position.y = 0.05
	root.add_child(plate)
	var model: Node3D = _obelisk_scene.instantiate()
	model.scale = Vector3(4.2, 3.2, 4.2)
	model.position.y = 0.1
	root.add_child(model)
	var glow := OmniLight3D.new()
	glow.light_color = Color("#ffd36a")
	glow.light_energy = 0.8
	glow.omni_range = 2.5
	glow.position.y = 2.2
	root.add_child(glow)
	var bar := _make_bar(1.4, 0.18, SIDE_COLOR[b.side])
	bar.name = "Bar"
	bar.position.y = 3.4
	root.add_child(bar)
	return root


func set_bar(node: Node3D, fill: float) -> void:
	node.get_node("Bar").set_instance_shader_parameter("fill", fill)


func _mat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = 0.9
	return m
