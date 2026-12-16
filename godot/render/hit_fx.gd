## Эффекты атак: взмах меча, удар голема, укус крыс, воздушное лезвие грифона, болт,
## заряды башен и обелиска, вспышки выстрела и звёздочки попаданий.
## Только картинка: время и урон берутся из событий симуляции.
class_name HitFx
extends RefCounted

const WHITE := Color(1, 1, 1)

static var _slash_shader: Shader = preload("res://render/slash.gdshader")
static var _cracks_shader: Shader = preload("res://render/cracks.gdshader")
static var _claws_shader: Shader = preload("res://render/claws.gdshader")

## Через сколько секунд после начала замаха оружие касается цели (по анимации).
const CONTACT := {"rune-guard": 0.26, "stone-golem": 0.3, "rat-pack": 0.17}


static func _quad(size: float, shader: Shader, flat := true) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2.ONE * size
	if flat:
		q.orientation = PlaneMesh.FACE_Y
	mi.mesh = q
	var m := ShaderMaterial.new()
	m.shader = shader
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi


static func _face(node: Node3D, from: Vector3, to: Vector3) -> void:
	var d := to - from
	d.y = 0
	if d.length() > 0.01:
		node.rotation.y = atan2(-d.x, -d.z)


## Вспышка поверх всего (её не закрывает модель цели): растёт и гаснет за time.
static func star(parent: Node, pos: Vector3, color: Color, size: float, time: float, tex := "glow", additive := true) -> void:
	var s := Sprite3D.new()
	s.texture = Fx.texture(tex)
	s.pixel_size = 1.0 / float(s.texture.get_width())
	var m := Fx.sprite_material(tex, additive).duplicate() as StandardMaterial3D
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	m.vertex_color_use_as_albedo = false
	m.albedo_color = color
	m.no_depth_test = true
	m.render_priority = 4
	s.material_override = m
	s.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	s.position = pos
	s.rotation.z = randf() * 0.6 - 0.3
	s.scale = Vector3.ONE * size * 0.35
	parent.add_child(s)
	var t := s.create_tween().set_parallel(true)
	t.tween_property(s, "scale", Vector3.ONE * size, time * 0.45).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_BACK)
	t.tween_property(m, "albedo_color:a", 0.0, time * 0.55).set_delay(time * 0.45)
	t.chain().tween_callback(s.queue_free)


## Звёздочка попадания: белая крестовая вспышка, круг цвета удара и искры.
static func impact(parent: Node, pos: Vector3, color: Color, size := 1.0) -> void:
	star(parent, pos, WHITE, 1.7 * size, 0.2)
	star(parent, pos, Color(color, 0.85), 1.25 * size, 0.24, "halo", false)
	Fx.sparks(parent, pos, color.lightened(0.3), int(5 + 3 * size), 3.2 * size)


## Взмах меча: дуга от правого края к левому на уровне пояса, звёздочка на цели.
static func slash(parent: Node, from: Vector3, to: Vector3, color: Color, reach: float) -> void:
	var arc := _quad(2.0, _slash_shader)
	arc.position = Vector3(from.x, 0.75, from.z)
	arc.scale = Vector3.ONE * reach
	_face(arc, from, to)
	arc.rotation.y += 0.25
	arc.set_instance_shader_parameter("tint", color)
	arc.set_instance_shader_parameter("span", 2.4)
	parent.add_child(arc)
	var t := arc.create_tween()
	t.tween_method(func(v): arc.set_instance_shader_parameter("progress", v), 0.0, 1.45, 0.24).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_QUAD)
	t.tween_callback(arc.queue_free)


## Удар голема: волна по земле, пыль, разлёт камешков, трещины и звёздочка.
static func slam(parent: Node, pos: Vector3, size: float) -> void:
	var ground := Vector3(pos.x, 0.05, pos.z)
	Fx.ring(parent, ground, Color("#fff3d6"), size * 0.3, size * 2.0, 0.42, 1.0)
	Fx.dust(parent, ground, size * 1.1)
	star(parent, ground + Vector3.UP * 0.9, WHITE, 2.4 * size, 0.22)
	var chips := CPUParticles3D.new()
	chips.one_shot = true
	chips.explosiveness = 1.0
	chips.amount = 9
	chips.lifetime = 0.7
	var chip := SphereMesh.new()
	chip.radius = 0.09
	chip.height = 0.12
	chip.radial_segments = 5
	chip.rings = 1
	chips.mesh = chip
	chips.material_override = Toon.color(Color("#9a8f80"))
	chips.position = ground + Vector3.UP * 0.1
	chips.direction = Vector3.UP
	chips.spread = 55
	chips.initial_velocity_min = 3.5
	chips.initial_velocity_max = 6.0
	chips.angular_velocity_min = -500
	chips.angular_velocity_max = 500
	chips.gravity = Vector3.DOWN * 22
	chips.scale_amount_min = 0.6
	chips.scale_amount_max = 1.3
	parent.add_child(chips)
	chips.finished.connect(chips.queue_free)
	var cracks := _quad(2.0, _cracks_shader)
	cracks.position = Vector3(pos.x, 0.025, pos.z)
	cracks.scale = Vector3.ONE * size * 0.95
	cracks.rotation.y = randf() * TAU
	(cracks.material_override as ShaderMaterial).set_shader_parameter("seed", randf() * 50.0)
	parent.add_child(cracks)
	var t := cracks.create_tween()
	t.tween_interval(1.4)
	t.tween_method(func(v): (cracks.material_override as ShaderMaterial).set_shader_parameter("fade", v), 1.0, 0.0, 0.9)
	t.tween_callback(cracks.queue_free)


## Укус крысы: три росчерка когтей поверх цели и мелкие искры.
static func bite(parent: Node, pos: Vector3, color: Color) -> void:
	var claws := _quad(1.0, _claws_shader, false)
	claws.position = pos + Vector3.UP * 0.3
	claws.scale = Vector3.ONE * 1.25
	claws.set_instance_shader_parameter("tint", color)
	parent.add_child(claws)
	var t := claws.create_tween()
	t.tween_method(func(v): claws.set_instance_shader_parameter("progress", v), 0.0, 1.0, 0.3)
	t.tween_callback(claws.queue_free)
	Fx.sparks(parent, pos, color.lightened(0.4), 4, 2.4)


## Воздушное лезвие грифона: белый полумесяц с бирюзовым краем и вихрь искр за ним.
static func gust_blade(color: Color) -> Node3D:
	var n := Node3D.new()
	var blade := _quad(2.0, _slash_shader)
	blade.name = "Blade"
	blade.scale = Vector3.ONE * 1.0
	blade.set_instance_shader_parameter("tint", color)
	blade.set_instance_shader_parameter("span", 2.2)
	blade.set_instance_shader_parameter("crescent", 1.0)
	n.add_child(blade)
	var inner := blade.duplicate() as MeshInstance3D
	inner.scale = Vector3.ONE * 0.68
	inner.position.z = 0.42
	inner.set_instance_shader_parameter("tint", Color(color, 0.6))
	inner.set_instance_shader_parameter("span", 2.2)
	inner.set_instance_shader_parameter("crescent", 1.0)
	n.add_child(inner)
	n.add_child(_trail(color, 0.2, 0.32))
	return n


## Направить лезвие по горизонтальной скорости.
static func aim_blade(node: Node3D, velocity: Vector3) -> void:
	velocity.y = 0
	if velocity.length() > 0.01:
		node.rotation.y = atan2(-velocity.x, -velocity.z)


## Порыв ветра в цель: белые клубы по кругу и звёздочка.
static func gust_hit(parent: Node, pos: Vector3, color: Color) -> void:
	impact(parent, pos, color, 1.0)
	var p := Fx.sprites(parent, pos, "soft", false, [Color(1, 1, 1, 0), Color(1, 1, 1, 0.75), Color(color, 0)], 10, 0.55, 0.45)
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_RING
	p.emission_ring_axis = Vector3.UP
	p.emission_ring_radius = 0.35
	p.emission_ring_inner_radius = 0.2
	p.emission_ring_height = 0.1
	p.direction = Vector3(1, 0.2, 0)
	p.spread = 180
	p.initial_velocity_min = 1.6
	p.initial_velocity_max = 2.6
	p.damping_min = 3.0
	p.damping_max = 4.0
	p.scale_amount_curve = Fx._curve([Vector2(0, 0.6), Vector2(1, 1.5)])


## Огонёк в хвосте снаряда: светящиеся точки остаются на пути и гаснут.
static func _trail(color: Color, size: float, life: float, additive := true) -> CPUParticles3D:
	var tail := CPUParticles3D.new()
	tail.amount = 28
	tail.lifetime = life
	# Сразу все частицы живые: на Mobile ещё не родившиеся рисуются чёрными кругами.
	tail.preprocess = life
	tail.local_coords = false
	var tm := QuadMesh.new()
	tm.size = Vector2.ONE * size * 2.0
	tail.mesh = tm
	tail.material_override = Fx.sprite_material("soft" if not additive else "glow", additive)
	if additive:
		tail.color_ramp = Fx._ramp([Color(1, 1, 1, 1), color, Color(color, 0)])
	else:
		tail.color_ramp = Fx._ramp([Color(color.lightened(0.5), 0.9), Color(color, 0.7), Color(color, 0)])
	tail.gravity = Vector3.ZERO
	tail.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	tail.emission_sphere_radius = size * 0.3
	tail.scale_amount_curve = Fx._curve([Vector2(0, 1), Vector2(1, 0.1)])
	tail.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return tail


## Заряд башни или обелиска: белое ядро, пульсирующий ореол цвета стороны и длинный след.
static func charge(color: Color, r: float) -> Node3D:
	var n := Node3D.new()
	n.add_child(_trail(color, r * 1.25, 0.3, false))
	var halo := Sprite3D.new()
	halo.texture = Fx.texture("soft")
	halo.pixel_size = r * 3.6 / float(halo.texture.get_width())
	var sm := Fx.sprite_material("soft", false).duplicate() as StandardMaterial3D
	sm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	sm.vertex_color_use_as_albedo = false
	sm.albedo_color = Color(color, 0.95)
	halo.material_override = sm
	halo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	n.add_child(halo)
	# Ядро — картинка, а не шар: шар получил бы тёмный контур от обводки сцены.
	var core := Sprite3D.new()
	core.texture = Fx.texture("soft")
	core.pixel_size = r * 1.5 / float(core.texture.get_width())
	var cm := sm.duplicate() as StandardMaterial3D
	cm.albedo_color = Color(1, 1, 1)
	cm.render_priority = 1
	core.material_override = cm
	core.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	n.add_child(core)
	var outer := Sprite3D.new()
	outer.name = "Pulse"
	outer.texture = Fx.texture("glow")
	outer.pixel_size = r * 5.0 / float(outer.texture.get_width())
	var hm := Fx.sprite_material("glow", true).duplicate() as StandardMaterial3D
	hm.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	hm.vertex_color_use_as_albedo = false
	hm.albedo_color = Color(color.lightened(0.2), 0.8)
	outer.material_override = hm
	outer.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	n.add_child(outer)
	return n


## Мерцание заряда в полёте (звезда ореола вращается и дышит).
static func spin_charge(node: Node3D, time: float) -> void:
	var pulse := node.get_node_or_null("Pulse") as Sprite3D
	if pulse:
		pulse.rotation.z = time * 5.0
		pulse.scale = Vector3.ONE * (0.85 + 0.2 * sin(time * 31.0))


## Болт арбалета: древко, наконечник, оперение цвета стороны и белый след.
static func bolt(color: Color) -> Node3D:
	var n := Node3D.new()
	var shaft := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = Vector3(0.07, 0.07, 0.85)
	shaft.mesh = b
	shaft.material_override = Toon.color(Color("#7a5230"))
	n.add_child(shaft)
	var tip := MeshInstance3D.new()
	var tm := PrismMesh.new()
	tm.size = Vector3(0.2, 0.22, 0.05)
	tip.mesh = tm
	tip.material_override = Toon.color(Color("#e8edf2"))
	tip.rotation.x = -PI / 2
	tip.position.z = -0.5
	n.add_child(tip)
	for i in 2:
		var fin := MeshInstance3D.new()
		var fm := BoxMesh.new()
		fm.size = Vector3(0.24, 0.02, 0.18) if i == 0 else Vector3(0.02, 0.24, 0.18)
		fin.mesh = fm
		fin.material_override = Toon.color(color)
		fin.position.z = 0.36
		n.add_child(fin)
	for m in n.get_children():
		(m as GeometryInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var streak := _trail(Color(1, 1, 1), 0.12, 0.14)
	streak.amount = 20
	n.add_child(streak)
	return n


## Вспышка выстрела у источника: короткая звезда и пара искр.
static func muzzle(parent: Node, pos: Vector3, color: Color, size := 1.0) -> void:
	Fx.flash(parent, pos, color.lightened(0.4), 1.3 * size, 0.12, "glow")
	Fx.sparks(parent, pos, color, 3, 2.0)
