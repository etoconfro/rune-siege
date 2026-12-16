## Эффекты боя: вспышки, пыль, взрыв руны, снаряды, прицел руны.
## Простые версии для G2; красоту доводим в G4.
class_name Fx
extends RefCounted


static func _unshaded(c: Color, alpha := 1.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = Color(c, alpha)
	if alpha < 1.0:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.disable_receive_shadows = true
	return m


## Разовая вспышка частиц. Удаляет себя сама.
static func burst(parent: Node, pos: Vector3, color: Color, amount: int, size: float, up := 2.5, life := 0.5) -> CPUParticles3D:
	var p := CPUParticles3D.new()
	p.one_shot = true
	p.explosiveness = 0.95
	p.amount = amount
	p.lifetime = life
	var mesh := SphereMesh.new()
	mesh.radius = 0.06 * size / 0.25
	mesh.height = mesh.radius * 2
	mesh.radial_segments = 6
	mesh.rings = 3
	p.mesh = mesh
	p.material_override = _unshaded(color)
	p.direction = Vector3.UP
	p.spread = 70
	p.initial_velocity_min = up * 0.5
	p.initial_velocity_max = up
	p.gravity = Vector3(0, -6, 0)
	p.scale_amount_min = 0.6
	p.scale_amount_max = 1.2
	var curve := Curve.new()
	curve.add_point(Vector2(0, 1))
	curve.add_point(Vector2(1, 0))
	p.scale_amount_curve = curve
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	p.position = pos
	parent.add_child(p)
	p.emitting = true
	p.finished.connect(p.queue_free)
	return p


static func dust(parent: Node, pos: Vector3, size: float) -> void:
	var p := burst(parent, pos + Vector3(0, 0.2, 0), Color("#d8c7a4"), int(20 * size), 0.5 * size, 2.0, 0.9)
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	p.emission_sphere_radius = size
	p.gravity = Vector3(0, -1, 0)


## Взрыв огненной руны: огонь, дым, вспышка света и подпалина на 4,5 с.
static func explosion(parent: Node, pos: Vector3, radius: float) -> void:
	var fire := burst(parent, pos + Vector3(0, 0.3, 0), Color("#ff9a2a"), 40, 0.9, 6.0, 0.6)
	fire.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	fire.emission_sphere_radius = radius * 0.5
	fire.color_ramp = _ramp([Color("#fff4b0"), Color("#ff8a1e"), Color("#a0301a")])
	fire.material_override.vertex_color_use_as_albedo = true
	var smoke := burst(parent, pos + Vector3(0, 0.5, 0), Color(0.25, 0.22, 0.2), 18, 1.4, 2.5, 1.2)
	smoke.gravity = Vector3(0, 1.5, 0)
	smoke.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	smoke.emission_sphere_radius = radius * 0.4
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


static func _ramp(colors: Array) -> Gradient:
	var g := Gradient.new()
	g.colors = PackedColorArray(colors)
	g.offsets = PackedFloat32Array([0.0, 0.4, 1.0])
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
	var halo := MeshInstance3D.new()
	var h := SphereMesh.new()
	h.radius = r
	h.height = r * 2
	halo.mesh = h
	halo.material_override = _unshaded(color, 0.45)
	n.add_child(halo)
	var tail := CPUParticles3D.new()
	tail.amount = 24
	tail.lifetime = 0.18
	tail.local_coords = false
	var tm := SphereMesh.new()
	tm.radius = r * 0.75
	tm.height = r * 1.5
	tail.mesh = tm
	tail.material_override = _unshaded(color, 0.5)
	tail.gravity = Vector3.ZERO
	tail.initial_velocity_min = 0
	tail.initial_velocity_max = 0
	var curve := Curve.new()
	curve.add_point(Vector2(0, 1))
	curve.add_point(Vector2(1, 0))
	tail.scale_amount_curve = curve
	n.add_child(tail)
	for m in [core, halo]:
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return n


## Прицел руны: круг на земле и огненный шар, падающий за время задержки.
static func rune_target(radius: float, color: Color) -> Node3D:
	var n := Node3D.new()
	var ring := MeshInstance3D.new()
	var q := QuadMesh.new()
	q.size = Vector2(radius * 2, radius * 2)
	q.orientation = PlaneMesh.FACE_Y
	ring.mesh = q
	var rm := ShaderMaterial.new()
	rm.shader = preload("res://render/ring.gdshader")
	ring.material_override = rm
	ring.set_instance_shader_parameter("tint", Color("#ff7a2a"))
	ring.position.y = 0.04
	n.add_child(ring)
	var ball := orb(Color("#ff8a1e"), 0.45)
	ball.name = "Ball"
	n.add_child(ball)
	return n


static func update_rune(node: Node3D, t: float) -> void:
	var ball: Node3D = node.get_node("Ball")
	ball.position = Vector3(-2.5 * (1 - t), 9.0 * (1 - t) + 0.3, 2.5 * (1 - t))
