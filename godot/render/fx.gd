## Эффекты боя: вспышки, пыль, взрыв руны, снаряды, прицел руны.
## Частицы-картинки из браузерной версии (godot/art/fx-*.png), этап G4.
class_name Fx
extends RefCounted


const ART := "res://art/fx-%s.png"

static var _textures := {}
static var _sprite_cache := {}


static var _puff_shader: Shader = preload("res://render/fire_puff.gdshader")


static func _unshaded(c: Color, alpha := 1.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = Color(c, alpha)
	if alpha < 1.0:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.disable_receive_shadows = true
	return m


## Текстуры эффектов браузерной версии (свечение, дым, огонь, вспышка, кольцо).
## soft — мягкое круглое пятно для дыма и пыли (рисуется здесь же).
static func texture(name: String) -> Texture2D:
	if not _textures.has(name):
		if name == "soft":
			var g := Gradient.new()
			g.colors = PackedColorArray([Color(1, 1, 1, 1), Color(1, 1, 1, 0.55), Color(1, 1, 1, 0)])
			g.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
			var t := GradientTexture2D.new()
			t.gradient = g
			t.fill = GradientTexture2D.FILL_RADIAL
			t.fill_from = Vector2(0.5, 0.5)
			t.fill_to = Vector2(1.0, 0.5)
			t.width = 64
			t.height = 64
			_textures[name] = t
		else:
			_textures[name] = load(ART % name)
	return _textures[name]


## Материал частиц-картинок: всегда лицом к камере, цвет и прозрачность — от частицы.
## additive — свечение складывается со светом под ним (искры, огонь, ореолы).
static func sprite_material(name: String, additive: bool) -> StandardMaterial3D:
	var key := name + ("+" if additive else "")
	if _sprite_cache.has(key):
		return _sprite_cache[key]
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if additive:
		m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	m.vertex_color_use_as_albedo = true
	m.albedo_texture = texture(name)
	m.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	m.disable_receive_shadows = true
	_sprite_cache[key] = m
	return m


## Свободные частицы храним вне дерева. На Mobile выключенные эмиттеры в
## сцене дают чёрные квадраты. Пул принадлежит сцене и освобождается вместе с ней.
class ParticlePool extends Node:
	const LIMIT := 36
	var spare: Array[CPUParticles3D] = []

	func _ready() -> void:
		for i in 10:
			spare.append(_make())

	func _make() -> CPUParticles3D:
		var p := CPUParticles3D.new()
		p.mesh = QuadMesh.new()
		p.one_shot = true
		p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		p.finished.connect(_release.bind(p), CONNECT_DEFERRED)
		return p

	func take() -> CPUParticles3D:
		var p: CPUParticles3D = spare.pop_back() if not spare.is_empty() else _make()
		p.emission_shape = CPUParticles3D.EMISSION_SHAPE_POINT
		p.initial_velocity_min = 0
		p.initial_velocity_max = 0
		p.damping_min = 0
		p.damping_max = 0
		p.scale_amount_curve = null
		return p

	func _release(p: CPUParticles3D) -> void:
		if spare.size() >= LIMIT:
			p.queue_free()
		else:
			p.get_parent().remove_child(p)
			spare.append(p)

	func _exit_tree() -> void:
		for p in spare:
			p.free()
		spare.clear()


static func pool(parent: Node) -> ParticlePool:
	var store := parent.get_node_or_null("ParticlePool") as ParticlePool
	if not store:
		store = ParticlePool.new()
		store.name = "ParticlePool"
		parent.add_child(store)
	return store


## Облачко частиц-картинок. fade — цвета по времени жизни (последний обычно прозрачный).
static func sprites(parent: Node, pos: Vector3, tex: String, additive: bool, fade: Array, amount: int, size: float, life: float) -> CPUParticles3D:
	var p := pool(parent).take()
	p.explosiveness = 0.9
	p.amount = amount
	p.lifetime = life
	(p.mesh as QuadMesh).size = Vector2.ONE * size
	p.material_override = sprite_material(tex, additive)
	p.color_ramp = _ramp(fade)
	p.direction = Vector3.UP
	p.spread = 180
	p.gravity = Vector3.ZERO
	p.scale_amount_min = 0.7
	p.scale_amount_max = 1.3
	p.angle_min = 0
	p.angle_max = 360
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	p.position = pos
	parent.add_child(p)
	p.restart()
	return p


static func _curve(points: Array) -> Curve:
	var c := Curve.new()
	c.max_value = 4.0
	for pt in points:
		c.add_point(pt)
	return c


## Искры: яркие точки разлетаются и гаснут (как sparks в src/render/effects.ts).
static func sparks(parent: Node, pos: Vector3, color: Color, count := 8, power := 4.0) -> CPUParticles3D:
	var p := sprites(parent, pos, "glow", true, [Color(1, 1, 1, 1), color, Color(color, 0)], count, 0.32, 0.45)
	p.initial_velocity_min = power * 0.45
	p.initial_velocity_max = power
	p.gravity = Vector3(0, -9, 0)
	p.damping_min = 1.0
	p.damping_max = 2.0
	p.scale_amount_curve = _curve([Vector2(0, 1), Vector2(1, 0.2)])
	return p


## Вспышка при попадании и появлении: искры цвета заряда. Подпись прежняя (G2).
static func burst(parent: Node, pos: Vector3, color: Color, amount: int, size: float, up := 2.5, _life := 0.5) -> CPUParticles3D:
	var p := sparks(parent, pos, color, amount, up * 1.4)
	(p.mesh as QuadMesh).size = Vector2.ONE * clampf(size * 0.9, 0.2, 0.7)
	return p


## Пыль: мягкие клубы песочного цвета расползаются и тают.
static func dust(parent: Node, pos: Vector3, size: float) -> void:
	var tan := Color("#d9c7a0")
	var p := sprites(parent, pos + Vector3(0, 0.25, 0), "soft", false, [Color(tan, 0.0), Color(tan, 0.85), Color(tan, 0)], int(10 + 8 * size), 0.9 * size, 1.1)
	p.color_ramp.offsets = PackedFloat32Array([0.0, 0.075, 1.0])
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_RING
	p.emission_ring_axis = Vector3.UP
	p.emission_ring_radius = size
	p.emission_ring_inner_radius = size * 0.3
	p.emission_ring_height = 0.1
	p.direction = Vector3(0, 0.4, 0)
	p.spread = 90
	p.initial_velocity_min = 0.6
	p.initial_velocity_max = 1.6
	p.damping_min = 1.0
	p.damping_max = 1.5
	p.scale_amount_curve = _curve([Vector2(0, 0.6), Vector2(1, 1.6)])


## Дым: тёмные клубы поднимаются и растут.
static func smoke(parent: Node, pos: Vector3, color: Color, amount: int, size: float, life: float, radius: float) -> CPUParticles3D:
	var p := sprites(parent, pos, "soft", false, [Color(color, 0), Color(color, 0.85), Color(color, 0)], amount, size, life)
	p.explosiveness = 0.7
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	p.emission_sphere_radius = radius
	p.spread = 30
	p.initial_velocity_min = 0.6
	p.initial_velocity_max = 1.6
	p.gravity = Vector3(0.3, 0.6, 0)
	p.damping_min = 0.3
	p.damping_max = 0.6
	p.scale_amount_curve = _curve([Vector2(0, 0.5), Vector2(1, 1.8)])
	return p


## Расходящееся кольцо на земле (появление бойца, ударная волна).
static func ring(parent: Node, pos: Vector3, color: Color, from: float, to: float, time: float, alpha := 0.9) -> void:
	var r := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(2, 2)
	q.orientation = PlaneMesh.FACE_Y
	r.mesh = q
	var m := ShaderMaterial.new()
	m.shader = preload("res://render/ring.gdshader")
	r.material_override = m
	r.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	r.position = Vector3(pos.x, 0.06, pos.z)
	r.scale = Vector3.ONE * from
	r.set_instance_shader_parameter("tint", Color(color, alpha))
	parent.add_child(r)
	var t := r.create_tween().set_parallel(true)
	t.tween_property(r, "scale", Vector3.ONE * to, time).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	t.tween_method(func(a): r.set_instance_shader_parameter("tint", Color(color, a)), alpha, 0.0, time)
	t.chain().tween_callback(r.queue_free)


## Призыв: кольцо цвета стороны, золотое кольцо и искры (как summon в браузере).
static func summon(parent: Node, pos: Vector3, color: Color, radius := 1.1) -> void:
	ring(parent, pos, color, radius * 0.3, radius * 1.4, 0.52, 0.95)
	ring(parent, pos, Color("#ffe7a0"), radius * 0.1, radius, 0.36, 0.8)
	sparks(parent, Vector3(pos.x, 0.3, pos.z), color.lightened(0.5), 10, 3.0)


## Душа погибшего: светлые огоньки цвета стороны медленно уходят вверх.
static func soul(parent: Node, pos: Vector3, color: Color) -> void:
	var p := sprites(parent, pos + Vector3(0, 0.8, 0), "glow", true, [Color(1, 0.97, 0.88, 0), Color(color, 1), Color(color, 0)], 12, 0.3, 1.0)
	p.explosiveness = 0.6
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	p.emission_box_extents = Vector3(0.3, 0.4, 0.3)
	p.spread = 15
	p.initial_velocity_min = 1.2
	p.initial_velocity_max = 2.4
	p.damping_min = 0.6
	p.damping_max = 0.8


## Мягкая вспышка-картинка: растёт и гаснет.
static func flash(parent: Node, pos: Vector3, color: Color, size: float, time: float, tex := "blast") -> void:
	var s := Sprite3D.new()
	s.texture = texture(tex)
	s.pixel_size = 1.0 / float(s.texture.get_width())
	s.material_override = sprite_material(tex, true).duplicate()
	(s.material_override as StandardMaterial3D).billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	(s.material_override as StandardMaterial3D).vertex_color_use_as_albedo = false
	(s.material_override as StandardMaterial3D).albedo_color = color
	s.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	s.position = pos
	s.scale = Vector3.ONE * size * 0.3
	parent.add_child(s)
	var t := s.create_tween().set_parallel(true)
	t.tween_property(s, "scale", Vector3.ONE * size, time).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUART)
	t.tween_property(s.material_override, "albedo_color:a", 0.0, time).set_ease(Tween.EASE_IN)
	t.chain().tween_callback(s.queue_free)


## Взрыв огненной руны: вспышка, огонь, дым, искры, ударная волна, свет и подпалина.
static func explosion(parent: Node, pos: Vector3, radius: float) -> void:
	var rocks := CPUParticles3D.new()
	rocks.one_shot = true
	rocks.amount = 17
	rocks.lifetime = 0.85
	rocks.explosiveness = 1.0
	var chip := SphereMesh.new()
	chip.radius = 0.13
	chip.height = 0.17
	chip.radial_segments = 5
	chip.rings = 1
	rocks.mesh = chip
	rocks.material_override = Toon.color(Color("#8e5035"))
	rocks.position = pos + Vector3.UP * 0.12
	rocks.direction = Vector3.UP
	rocks.spread = 65
	rocks.initial_velocity_min = 6
	rocks.initial_velocity_max = 10
	rocks.angular_velocity_min = -650
	rocks.angular_velocity_max = 650
	rocks.gravity = Vector3.DOWN * 25
	rocks.scale_amount_min = 0.5
	rocks.scale_amount_max = 1.35
	parent.add_child(rocks)
	rocks.finished.connect(rocks.queue_free)
	flash(parent, pos + Vector3(0, 0.8, 0), Color("#ffb24a"), radius * 1.5, 0.12)
	fireball(parent, pos, radius)
	dust(parent, pos, radius * 0.9)
	sparks(parent, pos + Vector3(0, 0.4, 0), Color("#ffb347"), 18, 7.0)
	ring(parent, pos, Color("#ffd9a0"), radius * 0.2, radius * 1.25, 0.46, 1.0)
	var light := OmniLight3D.new()
	light.light_color = Color("#ffb050")
	light.light_energy = 6.0
	light.omni_range = radius * 3
	light.position = pos + Vector3(0, 1.2, 0)
	parent.add_child(light)
	var lt := light.create_tween()
	lt.tween_property(light, "light_energy", 0.0, 0.35)
	lt.tween_callback(light.queue_free)
	var scorch := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(radius * 1.4, radius * 1.4)
	q.orientation = PlaneMesh.FACE_Y
	scorch.mesh = q
	var sm := ShaderMaterial.new()
	sm.shader = preload("res://render/scorch.gdshader")
	scorch.material_override = sm
	scorch.position = pos + Vector3(0, 0.02, 0)
	scorch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(scorch)
	var st := scorch.create_tween()
	st.tween_interval(3.0)
	st.tween_method(func(v): sm.set_shader_parameter("fade", v), 1.0, 0.0, 1.5)
	st.tween_callback(scorch.queue_free)


## Огненный гриб: клубы раздуваются, поднимаются, остывают до дыма и тают.
static func fireball(parent: Node, pos: Vector3, radius: float) -> void:
	var puffs := [[Vector2.ZERO, 0.62, 1.05, 1.0]]
	for i in 7:
		var a := TAU * i / 7.0 + randf() * 0.4
		puffs.append([Vector2(cos(a), sin(a)) * radius * randf_range(0.38, 0.55), 0.32, randf_range(0.6, 0.78), randf_range(0.75, 0.95)])
	for i in 3:
		var a := TAU * i / 3.0 + 0.5
		puffs.append([Vector2(cos(a), sin(a)) * radius * 0.2, 1.0, randf_range(0.55, 0.7), randf_range(1.05, 1.25)])
	for p in puffs:
		var ball := MeshInstance3D.new()
		var mesh := SphereMesh.new()
		mesh.radial_segments = 14
		mesh.rings = 8
		ball.mesh = mesh
		var m := ShaderMaterial.new()
		m.shader = _puff_shader
		ball.material_override = m
		ball.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		ball.set_instance_shader_parameter("seed", randf() * 10.0)
		var off: Vector2 = p[0]
		ball.position = pos + Vector3(off.x, radius * p[1], off.y)
		ball.scale = Vector3.ONE * 0.05
		parent.add_child(ball)
		var size: float = radius * p[2]
		var life: float = 1.15 * p[3]
		var t := ball.create_tween().set_parallel(true)
		t.tween_property(ball, "scale", Vector3.ONE * size, 0.2).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_BACK)
		t.tween_property(ball, "scale", Vector3.ONE * size * 1.25, life - 0.2).set_delay(0.2)
		t.tween_property(ball, "position:y", ball.position.y + radius * (0.5 + p[1]), life).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUAD)
		t.tween_property(ball, "position", ball.position + Vector3(off.x, 0, off.y) * 0.35, life).set_ease(Tween.EASE_OUT)
		t.tween_method(func(v): ball.set_instance_shader_parameter("age", v), 0.0, 1.0, life).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_SINE)
		t.chain().tween_callback(ball.queue_free)


## Падение башни: осколки кристалла, взрыв, клубы пыли и столб дыма.
static func collapse(parent: Node, pos: Vector3, top: Vector3, color: Color, king: bool, width: float) -> void:
	var shards := CPUParticles3D.new()
	shards.one_shot = true
	shards.explosiveness = 1.0
	shards.amount = 14 if king else 10
	shards.lifetime = 1.4
	var gem := SphereMesh.new()
	gem.radius = 0.12
	gem.height = 0.34
	gem.radial_segments = 4
	gem.rings = 1
	shards.mesh = gem
	shards.material_override = _unshaded(color.lerp(Color.WHITE, 0.2))
	shards.direction = Vector3.UP
	shards.spread = 75
	shards.initial_velocity_min = 3.8
	shards.initial_velocity_max = 7.5
	shards.gravity = Vector3(0, -16, 0)
	shards.angular_velocity_min = -400
	shards.angular_velocity_max = 400
	shards.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	shards.position = top
	parent.add_child(shards)
	shards.emitting = true
	shards.finished.connect(shards.queue_free)
	sparks(parent, top, color, 14, 6.0)
	explosion(parent, pos, 4.3 if king else 3.5)
	dust(parent, pos, width * 0.6)
	smoke(parent, pos + Vector3(0, 1.0, 0), Color(0.36, 0.32, 0.34), 12, 1.6, 2.6, width * 0.25)


## Дым и огоньки над раненой башней (как smolder в браузере). Зовётся каждый кадр:
## state хранит таймеры. ratio — доля здоровья: дым ниже 60 %, огоньки ниже 30 %.
## Постоянный CPUParticles3D здесь не годится: его ещё не выпущенные частицы
## рисуются чёрным квадратом, поэтому дым собран из коротких разовых выбросов.
static func smolder(parent: Node, top: Vector3, width: float, ratio: float, delta: float, state: Dictionary) -> void:
	if ratio > 0.6 or ratio <= 0:
		return
	var heat := 1.0 - ratio / 0.6
	state["smoke"] = float(state.get("smoke", 0.0)) - delta
	if state["smoke"] <= 0:
		state["smoke"] = 2.0 / (2.5 + heat * 8.0)
		var grey := Color("#9a948e") if heat > 0.5 else Color("#c4bfb8")
		var jitter := Vector3(randf_range(-0.35, 0.35) * width, randf_range(-0.2, 0.2), randf_range(-0.35, 0.35) * width)
		var p := smoke(parent, top + jitter, grey, 2, 1.0, 2.0, 0.2)
		p.direction = Vector3(0.4, 1, 0)
		p.spread = 12
		p.initial_velocity_min = 0.8
		p.initial_velocity_max = 1.3
		p.gravity = Vector3(0.3, 0.2, 0)
		p.scale_amount_curve = _curve([Vector2(0, 0.5), Vector2(1, 2.6)])
	if ratio > 0.3:
		return
	state["embers"] = float(state.get("embers", 0.0)) - delta
	if state["embers"] <= 0:
		state["embers"] = 0.12
		var jitter := Vector3(randf_range(-0.3, 0.3) * width, randf_range(-0.3, 0.2), randf_range(-0.3, 0.3) * width)
		var e := sprites(parent, top + jitter, "glow", true, [Color("#ffc04a"), Color("#ff7a26"), Color(1, 0.3, 0.1, 0)], 3, 0.38, 0.5)
		e.spread = 20
		e.initial_velocity_min = 1.0
		e.initial_velocity_max = 2.0


static func _ramp(colors: Array) -> Gradient:
	var g := Gradient.new()
	g.colors = PackedColorArray(colors)
	var offsets := PackedFloat32Array()
	for i in colors.size():
		offsets.append(float(i) / maxf(1.0, colors.size() - 1))
	g.offsets = offsets
	return g


## Арбалетный болт: тонкое древко с белым оперением.
static func bolt() -> Node3D:
	var n := Node3D.new()
	var shaft := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = Vector3(0.06, 0.06, 0.6)
	shaft.mesh = b
	shaft.material_override = _unshaded(Color("#6b4a2b"))
	n.add_child(shaft)
	var tip := MeshInstance3D.new()
	var t := BoxMesh.new()
	t.size = Vector3(0.18, 0.02, 0.14)
	tip.mesh = t
	tip.material_override = _unshaded(Color("#ffffff"))
	tip.position.z = 0.26
	n.add_child(tip)
	return n


## Магический заряд: яркое ядро, мягкий ореол и хвост-комета.
static func orb(color: Color, r: float) -> Node3D:
	var n := Node3D.new()
	var core := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r * 0.55
	s.height = r * 1.1
	core.mesh = s
	core.material_override = _unshaded(color.lightened(0.55))
	n.add_child(core)
	var halo := Sprite3D.new()
	halo.texture = texture("glow")
	halo.pixel_size = r * 4.0 / float(halo.texture.get_width())
	halo.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	var hm := sprite_material("glow", true).duplicate() as StandardMaterial3D
	hm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	hm.vertex_color_use_as_albedo = false
	hm.albedo_color = color
	halo.material_override = hm
	n.add_child(halo)
	var tail := CPUParticles3D.new()
	tail.amount = 24
	tail.lifetime = 0.18
	tail.local_coords = false
	var tm := QuadMesh.new()
	tm.size = Vector2(r * 2.2, r * 2.2)
	tail.mesh = tm
	tail.material_override = sprite_material("glow", true)
	tail.color = color
	tail.gravity = Vector3.ZERO
	tail.initial_velocity_min = 0
	tail.initial_velocity_max = 0
	var curve := Curve.new()
	curve.add_point(Vector2(0, 1))
	curve.add_point(Vector2(1, 0))
	tail.scale_amount_curve = curve
	n.add_child(tail)
	tail.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	for m in [core, halo]:
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return n


## Огненный шар мага в полёте: огненная комета (как у руны, но меньше), ядро со свечением,
## искры и тёплый свет, который скользит по земле вместе с шаром.
static func mage_fireball() -> Node3D:
	var n := Node3D.new()
	var ball := MeshInstance3D.new()
	var mesh := QuadMesh.new()
	mesh.size = Vector2(5.5, 3)
	mesh.center_offset.x = -1.5
	ball.mesh = mesh
	var flame := ShaderMaterial.new()
	flame.shader = preload("res://render/fireball.gdshader")
	flame.render_priority = 3
	ball.material_override = flame
	ball.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ball.name = "Ball"
	n.add_child(ball)
	var halo := Sprite3D.new()
	halo.texture = texture("glow")
	halo.pixel_size = 1.6 / float(halo.texture.get_width())
	var hm := sprite_material("glow", true).duplicate() as StandardMaterial3D
	hm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	hm.vertex_color_use_as_albedo = false
	hm.albedo_color = Color(1.0, 0.55, 0.15, 0.85)
	halo.material_override = hm
	halo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	n.add_child(halo)
	var embers := CPUParticles3D.new()
	embers.amount = 22
	embers.lifetime = 0.45
	embers.local_coords = false
	var q := QuadMesh.new()
	q.size = Vector2(0.13, 0.13)
	embers.mesh = q
	embers.material_override = sprite_material("glow", true)
	embers.color_ramp = _ramp([Color("#fff1b0"), Color("#ff8a20"), Color(0.9, 0.25, 0.05, 0.0)])
	embers.gravity = Vector3.UP * 2.0
	embers.direction = Vector3.UP
	embers.spread = 180
	embers.initial_velocity_min = 0.6
	embers.initial_velocity_max = 1.8
	embers.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	embers.emission_sphere_radius = 0.22
	embers.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	n.add_child(embers)
	var light := OmniLight3D.new()
	light.light_color = Color("#ff9a3a")
	light.light_energy = 2.2
	light.omni_range = 3.2
	n.add_child(light)
	return n


## Повернуть комету шара мага по скорости в плоскости камеры и оживить языки огня.
static func aim_mage_fireball(node: Node3D, velocity: Vector3, time: float) -> void:
	var ball: MeshInstance3D = node.get_node("Ball")
	var view := node.get_viewport().get_camera_3d().global_basis
	var v := view.inverse() * velocity
	ball.global_basis = (view * Basis(Vector3.BACK, atan2(v.y, v.x))).scaled(Vector3.ONE * 0.42)
	ball.set_instance_shader_parameter("progress", fmod(time * 1.6, 50.0))


## Заряд на посохе мага перед броском: вспышка, кольцо и искры.
static func mage_cast(parent: Node, pos: Vector3) -> void:
	flash(parent, pos, Color("#ffb04a"), 1.5, 0.22, "glow")
	sparks(parent, pos, Color("#ffc060"), 8, 2.5)


## Попадание огненного шара мага: вспышка, огненный клуб, искры, кольцо на весь радиус
## урона, вспышка света и подпалина на траве.
static func mage_blast(parent: Node, pos: Vector3, radius: float) -> void:
	flash(parent, pos + Vector3(0, 0.6, 0), Color("#ffb24a"), radius * 1.4, 0.14)
	fireball(parent, pos, radius * 0.55)
	sparks(parent, pos + Vector3(0, 0.3, 0), Color("#ffb347"), 16, 6.0)
	ring(parent, pos, Color("#ffcf8a"), radius * 0.25, radius, 0.36, 0.95)
	smoke(parent, pos + Vector3(0, 0.4, 0), Color(0.35, 0.28, 0.25, 0.55), 6, 0.9, 1.1, radius * 0.4)
	var light := OmniLight3D.new()
	light.light_color = Color("#ffa040")
	light.light_energy = 4.0
	light.omni_range = radius * 2.6
	light.position = pos + Vector3(0, 1.0, 0)
	parent.add_child(light)
	var lt := light.create_tween()
	lt.tween_property(light, "light_energy", 0.0, 0.3)
	lt.tween_callback(light.queue_free)
	var scorch := MeshInstance3D.new()
	var sq := QuadMesh.new()
	sq.size = Vector2(radius * 1.1, radius * 1.1)
	sq.orientation = PlaneMesh.FACE_Y
	scorch.mesh = sq
	var sm := ShaderMaterial.new()
	sm.shader = preload("res://render/scorch.gdshader")
	scorch.material_override = sm
	scorch.position = pos + Vector3(0, 0.025, 0)
	scorch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(scorch)
	var st := scorch.create_tween()
	st.tween_interval(1.2)
	st.tween_method(func(v): sm.set_shader_parameter("fade", v), 1.0, 0.0, 1.0)
	st.tween_callback(scorch.queue_free)


## Прицел руны: круг на земле и огненный шар, падающий за время задержки.
## Летящий огненный шар. Круга на земле нет: после броска радиус не показываем
## ни своему, ни чужому заклинанию.
static func rune_target(_radius: float, _color: Color) -> Node3D:
	var n := Node3D.new()
	var ball := MeshInstance3D.new()
	var mesh := QuadMesh.new()
	mesh.size = Vector2(5.5, 3)
	mesh.center_offset.x = -1.5
	ball.mesh = mesh
	var flame := ShaderMaterial.new()
	flame.shader = preload("res://render/fireball.gdshader")
	flame.render_priority = 3
	ball.material_override = flame
	ball.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ball.name = "Ball"
	n.add_child(ball)
	return n


static func update_rune(node: Node3D, t: float) -> void:
	var ball: MeshInstance3D = node.get_node("Ball")
	var u := 1.0 - t
	ball.position = Vector3(-5 * u, 0.34 + (7 + 11*t) * u, -1.2 * u)
	# В плоскости камеры хвост направлен против скорости снаряда.
	var camera := node.get_viewport().get_camera_3d()
	var view := camera.global_basis
	var v := view.inverse() * Vector3(5, 4 - 22*t, 1.2)
	ball.global_basis = view * Basis(Vector3.BACK, atan2(v.y, v.x))
	ball.set_instance_shader_parameter("progress", t)
