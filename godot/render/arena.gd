## Арена: поле, мосты, башни с полосками здоровья, руины, обелиски и камера 60°.
## Бой показывает battle_view.gd.
extends Node3D

const TILT_DEG := 60.0
const MODELS := "res://assets/models/"
const ART := "res://art/"
const SIDE_COLOR := {"player": Color("#3f7dff"), "enemy": Color("#ff4b3a")}
## Свечение кристаллов башен, как SIDE_GLOW в браузере.
const SIDE_GLOW := {"player": Color("#6fd2ff"), "enemy": Color("#ff6a5a")}
## Река по рядам 15–16 и мосты по столбцам 3–4 и 13–14 (как riverShape в terrain.ts).
const RIVER_CENTER := 0.0
const RIVER_HALF := 1.0
const WATER_LEVEL := -0.2
const BRIDGES := [Vector2(-6, -4), Vector2(4, 6)]

var _camera: Camera3D
var _shake_left := 0.0
var _shake_offset := Vector3.ZERO
## Сколько пикселей экрана сверху и снизу занимает интерфейс: поле вписываем между ними.
var inset_top := 0.0
var inset_bottom := 0.0
var placement := PlacementView.new()
var _towers: Array = []
var _bar_shader: Shader = preload("res://render/bar.gdshader")
var _props: Node3D
var _number_font: Font = preload("res://ui/fonts/rubik_black.tres")
var _obelisk_scene: PackedScene = preload("res://art/obelisk.glb")
var _glow_texture: Texture2D = preload("res://art/fx-glow.png")


func _ready() -> void:
	# В Mobile с MSAA контур получает глубину предыдущего кадра.
	# Рисуем глубину в том же кадре, сглаживаем уменьшением 3D-картинки.
	get_viewport().msaa_3d = Viewport.MSAA_DISABLED
	_build_light()
	_build_field()
	_build_decor()
	add_child(Butterflies.new())
	add_child(Ambience.new())
	_build_mood()
	_build_towers()
	add_child(placement)
	_camera = Camera3D.new()
	_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	_camera.rotation_degrees = Vector3(-TILT_DEG, 0, 0)
	_camera.position = Vector3(0, 40 * sin(deg_to_rad(TILT_DEG)), 40 * cos(deg_to_rad(TILT_DEG)) - 0.4)
	_camera.far = 200
	add_child(_camera)
	var outline := MeshInstance3D.new()
	var quad := QuadMesh.new()
	quad.size = Vector2(2, 2)
	outline.mesh = quad
	var om := ShaderMaterial.new()
	om.shader = preload("res://render/outline.gdshader")
	outline.material_override = om
	outline.extra_cull_margin = 16384
	outline.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_camera.add_child(outline)
	get_viewport().size_changed.connect(_fit_camera)
	_fit_camera()


## Кадр под экран: поле целиком между шапкой и рукой карт, с небольшим запасом
## (как fitCamera в браузере). Ортографическая камера: size — видимая высота мира.
func _fit_camera() -> void:
	var size := get_viewport().get_visible_rect().size
	get_viewport().scaling_3d_scale = clampf(sqrt(1500000.0 / maxf(1.0, size.x*size.y)), 1.0, 1.25)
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
	var hit := origin + dir * t - _shake_offset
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
	# Как в браузере: свет неба и земли считает toon.gdshader, солнце — здесь.
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color("#2f5a2c")
	env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color = Color.BLACK
	env.environment.ambient_light_energy = 0.0
	env.environment.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	env.environment.tonemap_exposure = 1.05
	# Свечение кристаллов, рун и вспышек — ореолы-картинки (fx-glow.png). Размытое
	# свечение движка (glow) выключено: с дымом оно даёт тёмные пятна и дорого на телефоне.
	add_child(env)
	var sun := DirectionalLight3D.new()
	add_child(sun)
	sun.look_at_from_position(Vector3(-13, 24, 9), Vector3.ZERO)
	sun.light_energy = 2.85 / PI
	sun.light_color = Color("#ffe5bd")
	sun.shadow_enabled = true
	sun.shadow_blur = 0.48
	sun.shadow_normal_bias = 1.0
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 60


## Настроение кадра поверх 3D, но под интерфейсом: тёплый свет солнца слева сверху
## и мягкое затемнение краёв.
func _build_mood() -> void:
	var layer := CanvasLayer.new()
	layer.layer = 0
	add_child(layer)
	var rect := ColorRect.new()
	rect.set_anchors_preset(Control.PRESET_FULL_RECT)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var m := ShaderMaterial.new()
	m.shader = preload("res://render/mood.gdshader")
	rect.material = m
	layer.add_child(rect)


## Поле, луга, мосты и бортик — рисунок браузерной версии (godot/art/field.glb,
## выгружен tools/godot-art). Вода, трава и тени облаков — шейдеры.
func _build_field() -> void:
	var field: Node3D = load(ART + "field.glb").instantiate()
	Toon.apply(field, false)
	for mi in field.find_children("*", "MeshInstance3D", true, false):
		# Земля плоская: тени принимает, сама не отбрасывает. Мосты и бортик — отбрасывают.
		var part := int(String(mi.name).trim_prefix("part"))
		if String(mi.name).begins_with("part") and part <= 4:
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(field)
	_build_water()
	_build_grass()
	var clouds_scene: Node3D = load(ART + "clouds.glb").instantiate()
	var src: MeshInstance3D = clouds_scene.find_children("*", "MeshInstance3D", true, false)[0]
	var clouds := MeshInstance3D.new()
	clouds.mesh = src.mesh
	clouds.transform = src.global_transform if src.is_inside_tree() else src.transform
	clouds.position.y = 0.05
	var cm := ShaderMaterial.new()
	cm.shader = preload("res://render/clouds.gdshader")
	var base: BaseMaterial3D = src.get_active_material(0)
	cm.set_shader_parameter("spots", base.albedo_texture)
	cm.render_priority = -1
	clouds.material_override = cm
	clouds.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(clouds)
	clouds_scene.free()


## Высота русла, как groundHeight в src/render/terrain.ts.
static func _ground_height(z: float) -> float:
	var d := absf(z - RIVER_CENTER)
	return -0.5 * (1.0 - smoothstep(RIVER_HALF - 0.3, RIVER_HALF + 0.12, d))


func _build_water() -> void:
	var waterline := RIVER_HALF
	while waterline > 0 and _ground_height(RIVER_CENTER + waterline) > WATER_LEVEL:
		waterline -= 0.01
	var water := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(140, 2 * (waterline + 0.15))
	water.mesh = plane
	water.position = Vector3(0, WATER_LEVEL, RIVER_CENTER)
	var m := ShaderMaterial.new()
	m.shader = preload("res://render/water.gdshader")
	m.set_shader_parameter("center", RIVER_CENTER)
	m.set_shader_parameter("half_width", waterline)
	m.set_shader_parameter("deep", _vec(Color("#1d6f9a").srgb_to_linear()))
	m.set_shader_parameter("shallow", _vec(Color("#3fb4d2").srgb_to_linear()))
	m.set_shader_parameter("foam", _vec(Color("#e9fbff").srgb_to_linear()))
	water.material_override = m
	water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(water)


## Небольшие пучки травы по полю, те же места, что в браузере (SeededRandom 476).
func _build_grass() -> void:
	var random := SeededRandom.new(476)
	var hw := ArenaGrid.WIDTH / 2.0
	var hh := ArenaGrid.HEIGHT / 2.0
	var verts := PackedVector3Array()
	for i in 380:
		var x := (random.next() * 2 - 1) * (hw - 0.2)
		var z := (random.next() * 2 - 1) * (hh - 0.2)
		if absf(z - RIVER_CENTER) < RIVER_HALF + 0.8 or absf(z) > hh * 0.55:
			continue
		var near_bridge := false
		for b in BRIDGES:
			if x > b.x - 0.32 and x < b.y + 0.32:
				near_bridge = true
		if near_bridge:
			continue
		for j in [-1, 0, 1]:
			var base: float = x + j * 0.055
			verts.append(Vector3(base - 0.05, 0, z))
			verts.append(Vector3(base + 0.05, 0, z))
			verts.append(Vector3(base + j * 0.09, 0.14 + random.next() * 0.17, z - 0.08))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = verts
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var grass := MeshInstance3D.new()
	grass.mesh = mesh
	var m := ShaderMaterial.new()
	m.shader = preload("res://render/grass.gdshader")
	grass.material_override = m
	grass.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(grass)


## Лес, камни и кувшинки вокруг поля: каждая деталь — MultiMesh с местами из браузера.
func _build_decor() -> void:
	var scene: Node3D = load(ART + "landscape.glb").instantiate()
	var places: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(ART + "landscape.json"))
	for name in places:
		var found := scene.find_children(name, "MeshInstance3D", true, false)
		if found.is_empty():
			push_warning("Нет детали пейзажа " + name)
			continue
		var src: MeshInstance3D = found[0]
		var mesh: ArrayMesh = src.mesh.duplicate()
		for i in mesh.get_surface_count():
			mesh.surface_set_material(i, Toon.material_for(src.get_active_material(i), Toon._has_colors(mesh, i)))
		var list: Array = places[name]["matrices"]
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = mesh
		mm.instance_count = list.size() / 16
		for k in mm.instance_count:
			var e := list.slice(k * 16, k * 16 + 16)
			var basis := Basis(Vector3(e[0], e[1], e[2]), Vector3(e[4], e[5], e[6]), Vector3(e[8], e[9], e[10]))
			mm.set_instance_transform(k, Transform3D(basis, Vector3(e[12], e[13], e[14])))
		var mmi := MultiMeshInstance3D.new()
		mmi.multimesh = mm
		if not places[name]["shadow"]:
			mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mmi)
	scene.free()


## Кристалл цвета стороны над крышей: из него башня стреляет. Как в ArenaView.addTowers.
func _make_crystal(side: String, king: bool) -> Node3D:
	var crystal := Node3D.new()
	var glow: Color = SIDE_GLOW[side]
	var gem := MeshInstance3D.new()
	gem.mesh = _octahedron(0.42 if king else 0.34)
	gem.scale = Vector3(1, 1.7, 1)
	var gm := StandardMaterial3D.new()
	gm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	gm.albedo_color = glow.lerp(Color.WHITE, 0.15)
	gem.material_override = gm
	crystal.add_child(gem)
	var halo := Sprite3D.new()
	halo.texture = _glow_texture
	halo.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	halo.pixel_size = (2.2 if king else 1.8) / float(_glow_texture.get_width())
	halo.modulate = glow
	halo.shaded = false
	halo.alpha_cut = SpriteBase3D.ALPHA_CUT_DISABLED
	halo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var hm := StandardMaterial3D.new()
	hm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	hm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	hm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	hm.albedo_texture = _glow_texture
	hm.albedo_color = glow
	hm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	hm.no_depth_test = false
	hm.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	halo.material_override = hm
	crystal.add_child(halo)
	crystal.position.y = _crystal_y(king)
	return crystal


static func _vec(c: Color) -> Vector3:
	return Vector3(c.r, c.g, c.b)


static func _crystal_y(king: bool) -> float:
	return 4.9 if king else 4.15


static func _octahedron(r: float) -> ArrayMesh:
	var p := [Vector3(r, 0, 0), Vector3(-r, 0, 0), Vector3(0, r, 0), Vector3(0, -r, 0), Vector3(0, 0, r), Vector3(0, 0, -r)]
	var faces := [[2, 4, 0], [2, 0, 5], [2, 5, 1], [2, 1, 4], [3, 0, 4], [3, 5, 0], [3, 1, 5], [3, 4, 1]]
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for f in faces:
		for i in [0, 2, 1]:
			st.add_vertex(p[f[i]])
	st.generate_normals()
	return st.commit()


func _build_towers() -> void:
	var towers: Node3D = load(ART + "towers.glb").instantiate()
	_props = load(ART + "props.glb").instantiate()
	_props.hide()
	add_child(_props)
	for slot in ArenaGrid.all_towers():
		var area: Rect2i = slot["area"]
		var king: bool = slot["kind"] == "king"
		var side: String = slot["side"]
		var root := Node3D.new()
		root.position = ArenaGrid.sim_to_world(ArenaGrid.rect_center(area))
		add_child(root)
		var body := Node3D.new()
		root.add_child(body)
		var model: Node3D = towers.find_child("tower_%s_%s" % [side, "king" if king else "side"], true, false).duplicate()
		model.transform = Transform3D.IDENTITY
		Toon.apply(model)
		body.add_child(model)
		var crystal := _make_crystal(side, king)
		body.add_child(crystal)
		var ruins: Node3D = _props.find_child("ruins_%d" % area.size.x, true, false).duplicate()
		ruins.transform = Transform3D.IDENTITY
		Toon.apply(ruins)
		ruins.visible = false
		root.add_child(ruins)
		# Полоска здоровья с цифрами внутри: жирный мультяшный шрифт с толстой обводкой.
		var bar := _make_bar(2.8 if king else 2.4, 0.64 if king else 0.6, SIDE_COLOR[side])
		bar.position.y = 6.75 if king else 5.8
		root.add_child(bar)
		var label := Label3D.new()
		label.font = _number_font
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.no_depth_test = true
		label.font_size = 64
		label.pixel_size = 0.0088 if king else 0.0084
		label.outline_size = 18
		label.modulate = Color.WHITE
		label.outline_modulate = SIDE_COLOR[side].darkened(0.62)
		label.position.y = bar.position.y + 0.02
		label.render_priority = 13
		label.outline_render_priority = 12
		root.add_child(label)
		_towers.append({
			"root": root, "body": body, "model": model, "crystal": crystal, "king": king,
			"ruins": ruins, "label": label, "bar": bar, "fallen": false, "hit_at": -10.0, "shot_at": -10.0,
			"smolder": {}, "ratio": 1.0, "side": side, "width": area.size.x,
		})
	towers.free()


## Выстрел башни: кристалл вспыхивает, башня коротко «приседает».
func tower_shot(index: int) -> void:
	if index >= 0 and index < _towers.size():
		_towers[index]["shot_at"] = _now()


## Попадание по башне: лёгкая дрожь и белая вспышка.
func tower_hit(index: int) -> void:
	if index >= 0 and index < _towers.size():
		_towers[index]["hit_at"] = _now()


static func _now() -> float:
	return Time.get_ticks_msec() / 1000.0


## Тряска камеры. strength 1 — взрыв руны, меньше — удар голема.
func shake(strength := 1.0) -> void:
	_shake_left = maxf(_shake_left, 0.18 * strength)


func _process(delta: float) -> void:
	if _shake_left > 0:
		_shake_left = maxf(0, _shake_left - delta)
		var offset := Vector3(sin(123 * _shake_left), 0, cos(94 * _shake_left)) * _shake_left * 0.62
		_camera.position += offset - _shake_offset
		_shake_offset = offset
	var now := _now()
	for i in _towers.size():
		var t: Dictionary = _towers[i]
		if t["fallen"]:
			continue
		var body: Node3D = t["body"]
		var root: Node3D = t["root"]
		var top: Vector3 = root.position + Vector3(0, _crystal_y(t["king"]), 0)
		Fx.smolder(self, top, t["width"] * 0.5, t["ratio"], minf(delta, 0.1), t["smolder"])
		var shake := maxf(0.0, 1.0 - (now - t["hit_at"]) / 0.14)
		var phase: float = (now - t["hit_at"]) * 90.0
		body.position = Vector3(sin(phase) * 0.06 * shake, 0, sin(phase * 1.3) * 0.05 * shake)
		var kick := maxf(0.0, 1.0 - (now - t["shot_at"]) / 0.18)
		body.scale = Vector3(1 + 0.025 * kick, 1 - 0.04 * kick, 1 + 0.025 * kick)
		Toon.flash(t["model"], maxf(shake * 0.16, placement.glow("tower_%d" % i)))
		var crystal: Node3D = t["crystal"]
		crystal.rotation.y = now / 0.7
		crystal.position.y = _crystal_y(t["king"]) + sin(now / 0.52 + root.position.x) * 0.09
		crystal.scale = Vector3.ONE * (1 + 0.35 * kick)


func _make_bar(w: float, h: float, tint: Color) -> MeshInstance3D:
	var bar := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(w, h)
	bar.mesh = q
	var m := ShaderMaterial.new()
	m.shader = _bar_shader
	m.render_priority = 10
	bar.material_override = m
	bar.set_instance_shader_parameter("aspect", w/h)
	bar.set_instance_shader_parameter("tint", tint.lightened(0.10))
	bar.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return bar


func reset_towers() -> void:
	for t in _towers:
		t["body"].visible = true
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
			var crystal: Node3D = view["crystal"]
			Fx.collapse(battle, view["root"].position, crystal.global_position, SIDE_GLOW[view["side"]], view["king"], view["width"])
			battle.sound.emit("tower")
			battle.tower_fallen.emit(tower.side, view["root"].position)
		view["body"].visible = up
		view["ruins"].visible = not up
		view["label"].visible = up
		view["bar"].visible = up
		view["label"].text = str(int(tower.hp))
		view["bar"].set_instance_shader_parameter("fill", tower.hp / tower.max_hp)
		view["ratio"] = tower.hp / tower.max_hp if up else 0.0


## Обелиск цвета стороны с золотой руной (как ArenaView.obelisk) и полоска здоровья
## (тает со временем жизни).
## Рунный обелиск: своя модель (tools/blender/obelisk.py → art/obelisk.glb).
## Материалы ob_team и ob_team_dark перекрашиваются в цвет стороны.
func make_obelisk(b: Fighter) -> Node3D:
	var root := Node3D.new()
	root.position = ArenaGrid.sim_to_world(b.pos)
	var model: Node3D = _obelisk_scene.instantiate()
	var team: Color = SIDE_COLOR[b.side]
	for m in model.find_children("*", "MeshInstance3D", true, false):
		var mi := m as MeshInstance3D
		for i in mi.mesh.get_surface_count():
			var src := mi.mesh.surface_get_material(i) as StandardMaterial3D
			if src == null or not src.resource_name.begins_with("ob_team"):
				continue
			var mat := src.duplicate() as StandardMaterial3D
			mat.albedo_color = team if src.resource_name == "ob_team" else team.darkened(0.42)
			mi.set_surface_override_material(i, mat)
	Toon.apply(model)
	root.add_child(model)
	# Свечение кристалла на лицевой стороне.
	var halo := Sprite3D.new()
	halo.texture = _glow_texture
	halo.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	halo.pixel_size = 1.5 / float(_glow_texture.get_width())
	var hm := StandardMaterial3D.new()
	hm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	hm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	hm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	hm.albedo_texture = _glow_texture
	hm.albedo_color = Color("#ffcf5a")
	hm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	hm.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	halo.material_override = hm
	halo.position = Vector3(0, 2.05, 0.7)
	root.add_child(halo)
	var bar := _make_bar(1.7, 0.36, SIDE_COLOR[b.side])
	bar.name = "Bar"
	bar.position.y = 4.75
	root.add_child(bar)
	return root


func set_bar(node: Node3D, fill: float) -> void:
	node.get_node("Bar").set_instance_shader_parameter("fill", fill)
