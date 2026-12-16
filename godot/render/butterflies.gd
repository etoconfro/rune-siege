## Живой фон: бабочки порхают над травой и у края поля (как src/render/ambient.ts).
## Все бабочки — один MultiMesh; взмах крыльев — сжатие по ширине, так дёшево.
class_name Butterflies
extends MultiMeshInstance3D

const COLORS := [Color("#fff3b8"), Color("#ffffff"), Color("#9fd4ff"), Color("#ffb347"), Color("#f7a8d8")]

var _flock: Array = []


## Тот же повторяемый шум, что decorRandom в src/render/terrain.ts.
class DecorRandom:
	var s: int

	func _init(seed: int) -> void:
		s = seed & 0xFFFFFFFF

	func next() -> float:
		s = (s * 1664525 + 1013904223) & 0xFFFFFFFF
		return s / 4294967296.0


func _init(count := 10) -> void:
	var rand := DecorRandom.new(17)
	multimesh = MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = true
	multimesh.mesh = _wings()
	multimesh.instance_count = count
	var m := ShaderMaterial.new()
	m.shader = Toon._double_shader()
	m.set_shader_parameter("cel", false)
	m.set_shader_parameter("use_vertex_color", true)
	material_override = m
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var edge := ArenaGrid.WIDTH / 2.0
	for i in count:
		var outside := i % 2 == 0
		var side := -1.0 if rand.next() < 0.5 else 1.0
		var x := side * (edge + 0.5 + rand.next() * 3) if outside else (rand.next() * 2 - 1) * (edge - 2)
		var z := (rand.next() * 2 - 1) * (ArenaGrid.HEIGHT / 2.0 - 2)
		_flock.append({
			"x": x, "z": z,
			"phase": [rand.next() * 9, rand.next() * 9, rand.next() * 9, rand.next() * 9],
			"speed": 0.7 + rand.next() * 0.6,
			"wander": 1.6 if outside else 2.6,
		})
		multimesh.set_instance_color(i, COLORS[i % COLORS.size()])


## Два крыла-лепестка по бокам от тела, в плоскости земли.
static func _wings() -> ArrayMesh:
	var outline := PackedVector2Array([Vector2.ZERO])
	var curves := [
		[Vector2(0, 0), Vector2(0.08, 0.2), Vector2(0.28, 0.2), Vector2(0.24, 0.02)],
		[Vector2(0.24, 0.02), Vector2(0.26, -0.1), Vector2(0.12, -0.18), Vector2(0, 0)],
	]
	for c in curves:
		for k in range(1, 7):
			var t := k / 6.0
			var u := 1.0 - t
			outline.append(c[0] * u * u * u + c[1] * 3 * u * u * t + c[2] * 3 * u * t * t + c[3] * t * t * t)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for mirror in [1.0, -1.0]:
		for i in range(1, outline.size() - 1):
			for p in [outline[0], outline[i], outline[i + 1]]:
				st.set_normal(Vector3.UP)
				st.add_vertex(Vector3(p.x * mirror, 0, -p.y) * 1.7)
	return st.commit()


func _place(b: Dictionary, t: float) -> Vector3:
	var ph: Array = b["phase"]
	var s: float = t * b["speed"]
	return Vector3(
		b["x"] + sin(s * 0.45 + ph[0]) * b["wander"] + sin(s * 1.7 + ph[1]) * 0.45,
		0.85 + sin(s * 2.3 + ph[2]) * 0.3 + sin(s * 5.1 + ph[3]) * 0.08,
		b["z"] + cos(s * 0.37 + ph[1]) * b["wander"] + sin(s * 1.3 + ph[3]) * 0.45
	)


func _process(_delta: float) -> void:
	var t := Time.get_ticks_msec() / 1000.0
	for i in _flock.size():
		var b: Dictionary = _flock[i]
		var p := _place(b, t)
		var q := _place(b, t + 0.05)
		var flap := absf(sin(t * 17 * b["speed"] + b["phase"][0]))
		var basis := Basis(Vector3.UP, atan2(q.x - p.x, q.z - p.z)) * Basis.from_scale(Vector3(0.15 + 0.85 * flap, 1, 1))
		multimesh.set_instance_transform(i, Transform3D(basis, p))
