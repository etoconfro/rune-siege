## Оригинальные детали RUNE SIEGE, CC0. Одна сетка на подвижную часть.
extends RefCounted

static var _cache := {}
var _joint := -1
var _binds := {}
var _surface := SurfaceTool.new()
var _sphere := SphereMesh.new()


func _init() -> void:
	_sphere.radius = 1
	_sphere.height = 2
	_sphere.radial_segments = 12
	_sphere.rings = 6
	_surface.begin(Mesh.PRIMITIVE_TRIANGLES)


## Скруглённые объёмы в локальных осях. power < 1 даёт более плоские грани камня.
func _shape(pos: Vector3, size: Vector3, tint: Color, rot := Vector3.ZERO, power := 1.0) -> void:
	var basis := Basis.from_euler(rot)
	var arrays := _sphere.surface_get_arrays(0)
	var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var color := tint.srgb_to_linear()
	for i in arrays[Mesh.ARRAY_INDEX]:
		var v := vertices[i]
		var normal := v
		if power < 1.0:
			for k in 3:
				normal[k] = signf(v[k]) * pow(absf(v[k]), 2.0 - power)
				v[k] = signf(v[k]) * pow(absf(v[k]), power)
		if _joint >= 0:
			_surface.set_bones(PackedInt32Array([_joint,0,0,0]))
			_surface.set_weights(PackedFloat32Array([1,0,0,0]))
		_surface.set_normal(basis * (normal / size).normalized())
		_surface.set_color(color)
		_surface.add_vertex(pos + basis * (v * size))


func part(key: String, team := Color.WHITE) -> MeshInstance3D:
	var cache_key := [key, team]
	if not _cache.has(cache_key):
		match key:
			"mouse": _mouse(team)
			"feet": _feet()
			"mantle": _mantle(team)
			"wing": _wing(false)
			"tip": _wing(true)
		_surface.index()
		_cache[cache_key] = _surface.commit()
	var part_mesh := MeshInstance3D.new()
	part_mesh.mesh = _cache[cache_key]
	var mat := Toon.color(Color.WHITE)
	mat.set_shader_parameter("use_vertex_color", true)
	mat.set_shader_parameter("rim_strength", 0.22)
	part_mesh.material_override = mat
	return part_mesh


func _mouse(team: Color) -> void:
	var fur := Color("#ad5435")
	var cocoa := Color("#672e25")
	var cream := Color("#ffdf9e")
	_shape(Vector3(0,0.34,-0.16), Vector3(0.32,0.31,0.39), fur)
	_shape(Vector3(0,0.48,0.04), Vector3(0.35,0.19,0.23), team)
	_shape(Vector3(0,0.53,0.26), Vector3(0.325,0.32,0.305), Color("#d67a40"))
	for s in [-1.0,1.0]:
		_shape(Vector3(s*0.235,0.746,0.121), Vector3(0.174,0.185,0.112), cocoa)
		_shape(Vector3(s*0.24,0.79,0.169), Vector3(0.122,0.133,0.091), Color("#fa9f70"))
		_shape(Vector3(s*0.144,0.64,0.50), Vector3(0.077,0.107,0.073), Color("#27172b"))
		_shape(Vector3(s*0.14,0.69,0.551), Vector3.ONE*0.028, Color.WHITE)
		_shape(Vector3(s*0.09,0.487,0.544), Vector3(0.13,0.117,0.136), cream)
	_shape(Vector3(0,0.564,0.65), Vector3(0.079,0.063,0.068), cocoa)
	_shape(Vector3(0,0.36,-0.51), Vector3(0.069,0.067,0.205), cocoa, Vector3(0.36,-0.6,0))
	_shape(Vector3(0.166,0.45,-0.681), Vector3(0.135,0.053,0.06), cocoa, Vector3(0,0,0.32))


func _feet() -> void:
	for s in [-1.0,1.0]:
		_shape(Vector3(0.181*s,0.116,0.26*s), Vector3(0.117,0.11,0.162), Color("#793424"))


func _mantle(team: Color) -> void:
	_shape(Vector3(0,0.315,-0.11), Vector3(0.365,0.249,0.49), Color("#edb348"), Vector3.ZERO,0.74)
	_shape(Vector3(0,0.36,-0.10), Vector3(0.356,0.236,0.45), team, Vector3.ZERO,0.74)
	_shape(Vector3(0,0.563,-0.09), Vector3(0.235,0.076,0.29), Color("#62302a"), Vector3.ZERO,0.62)
	_shape(Vector3(0,0.618,-0.10), Vector3(0.127,0.058,0.127), Color("#ffd66e"), Vector3(0,PI/4,0),0.52)
	_shape(Vector3(0,0.657,-0.10), Vector3(0.086,0.05,0.086), team, Vector3(0,PI/4,0),0.52)


func _wing(outer: bool) -> void:
	# Перекрывающиеся маховые перья и короткий второй ряд над стыком.
	for i in 6:
		var t := i/5.0
		var x := 0.11 + 0.117*i
		var angle := -0.11 - 0.35*t - (0.46 if outer else 0.0)
		var color := Color("#975438").lerp(Color("#512c32"), t) if outer else Color("#eed1a4")
		var length := 0.44 - (0.12*t if outer else 0.0)
		_shape(Vector3(x,0.04*t,-0.29 + (0.21*t if outer else 0.0)),Vector3(0.118,0.071,length), color,Vector3(0,angle,0))
		_shape(Vector3(x-0.045,0.06,-0.104),Vector3(0.115,0.076,0.262),Color("#dfa158") if outer else Color("#e4b982"),Vector3(0,angle,0))
	_shape(Vector3(0.36,0.096,0.028),Vector3(0.463,0.108,0.16),Color("#e6b475") if outer else Color("#ffe3b6"))


## Кости и поза покоя взяты из stone-golem.glb. Каждый валун следует за одной костью.
func dress_golem(body: MeshInstance3D, team: Color) -> void:
	if not _cache.has(team):
		for i in body.skin.get_bind_count():
			_binds[body.skin.get_bind_name(i)] = i
		var stone := Color("#536589")
		var plate := Color("#8599b1")
		var dark := Color("#273352")
		var moss := Color("#58903d")
		var glow := Color("#66ffec")
		_joint = _binds[&"Hips"]
		_shape(Vector3(0,0.88,0),Vector3(0.47,0.28,0.33),dark,Vector3.ZERO,0.72)
		_joint = _binds[&"Abdomen"]
		_shape(Vector3(0,1.15,0),Vector3(0.51,0.28,0.43),stone,Vector3.ZERO,0.64)
		_joint = _binds[&"Torso"]
		_shape(Vector3(0,1.57,0),Vector3(0.66,0.5,0.55),plate,Vector3.ZERO,0.65)
		for s in [-1,1]:
			var flip := Vector3(0,0,PI/4)
			_shape(Vector3(0,1.55,s*0.52),Vector3(0.24,0.24,0.108),dark,flip,0.57)
			_shape(Vector3(0,1.55,s*0.59),Vector3(0.163,0.163,0.091),glow,flip,0.53)
			_shape(Vector3(0,1.55,s*0.668),Vector3(0.086,0.086,0.035),team,flip,0.53)
		_joint = _binds[&"Head"]
		_shape(Vector3(0,2.14,0.32),Vector3(0.43,0.435,0.48),stone,Vector3.ZERO,0.62)
		_shape(Vector3(0,2.235,0.721),Vector3(0.35,0.146,0.118),dark,Vector3(-0.45,0,0),0.65)
		_shape(Vector3(-0.056,2.522,0.235),Vector3(0.354,0.11,0.309),moss)
		_shape(Vector3(0,2.61,0.27),Vector3(0.159,0.066,0.159),Color("#f6b93e"),Vector3(0,PI/4,0),0.44)
		_shape(Vector3(0,2.66,0.27),Vector3(0.104,0.067,0.104),team,Vector3(0,PI/4,0),0.48)
		for s in [-1,1]:
			_shape(Vector3(0.15*s,2.27,0.81),Vector3(0.069,0.087,0.062),glow)
			_shape(Vector3(0.19*s,2.404,0.713),Vector3(0.218,0.076,0.137),plate,Vector3(0,0,0.19*s),0.64)
		for s in [-1,1]:
			var side := "L" if s > 0 else "R"
			_joint = _binds["UpperArm"+side]
			_shape(Vector3(s*0.728,1.55,0),Vector3(0.30,0.54,0.31),dark)
			_shape(Vector3(s*0.782,1.854,0),Vector3(0.42,0.373,0.47),plate,Vector3(0,0,-s*0.23),0.66)
			_shape(Vector3(s*0.77,2.119,0),Vector3(0.384,0.172,0.42),moss)
			for k in 3:
				_shape(Vector3(s*(0.66+0.138*k),2.235,0.18-0.17*k),Vector3(0.146,0.103,0.17),Color("#93bf42"))
			_joint = _binds["LowerArm"+side]
			_shape(Vector3(s*0.925,0.994,0),Vector3(0.324,0.34,0.318),stone)
			_shape(Vector3(s*0.962,0.973,0),Vector3(0.338,0.07,0.366),glow)
			_shape(Vector3(s*1.01,0.615,0.07),Vector3(0.439,0.435,0.46),plate,Vector3.ZERO,0.68)
			for k in 3:
				_shape(Vector3(s*(0.771+0.23*k),0.49,0.444),Vector3(0.14,0.225,0.14),stone,Vector3.ZERO,0.69)
			_joint = _binds["UpperLeg"+side]
			_shape(Vector3(s*0.284,0.78,0),Vector3(0.215,0.34,0.245),dark)
			_joint = _binds["LowerLeg"+side]
			_shape(Vector3(s*0.284,0.473,0),Vector3(0.242,0.255,0.282),stone)
			_joint = _binds["Foot"+side]
			_shape(Vector3(s*0.292,0.18,0.062),Vector3(0.278,0.18,0.42),plate,Vector3.ZERO,0.58)
		_surface.index()
		_cache[team] = _surface.commit()
	body.mesh = _cache[team]
	var mat := Toon.color(Color.WHITE)
	mat.set_shader_parameter("use_vertex_color",true)
	mat.set_shader_parameter("rim_strength",0.22)
	body.material_override = mat
