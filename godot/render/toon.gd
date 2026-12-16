## Перевод моделей в рисованный вид: материалы из glTF заменяются на toon.gdshader
## с той же краской, текстурой и цветами вершин. Один мультяшный материал на исходный.
class_name Toon
extends RefCounted

static var _shader: Shader = preload("res://render/toon.gdshader")
static var _double: Shader
static var _cache := {}


## Тот же шейдер без отсечения изнанки — для тонких пластин (крылья грифона, листья).
static func _double_shader() -> Shader:
	if _double == null:
		_double = Shader.new()
		_double.code = _shader.code.replace("render_mode diffuse_lambert,", "render_mode cull_disabled, diffuse_lambert,")
	return _double


## cel = false — мягкий свет без ступени (земля, мосты, бортик).
static func material_for(source: Material, vertex_color := false, cel := true) -> Material:
	if source == null or not (source is BaseMaterial3D):
		return source
	var key := [source, vertex_color, cel]
	if _cache.has(key):
		return _cache[key]
	var s := source as BaseMaterial3D
	if s.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED and s.transparency != BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR:
		_cache[key] = source
		return source
	if s.shading_mode == BaseMaterial3D.SHADING_MODE_UNSHADED:
		_cache[key] = source
		return source
	var m := ShaderMaterial.new()
	m.shader = _double_shader() if s.cull_mode == BaseMaterial3D.CULL_DISABLED else _shader
	m.set_shader_parameter("albedo", s.albedo_color)
	if s.albedo_texture:
		m.set_shader_parameter("albedo_texture", s.albedo_texture)
		m.set_shader_parameter("use_texture", true)
	m.set_shader_parameter("use_vertex_color", vertex_color or s.vertex_color_use_as_albedo)
	m.set_shader_parameter("cel", cel)
	_cache[key] = m
	return m


## Все сетки узла и его потомков — в рисованный вид.
static func apply(root: Node, cel := true) -> void:
	var nodes := root.find_children("*", "MeshInstance3D", true, false)
	if root is MeshInstance3D:
		nodes.append(root)
	for node in nodes:
		var mi := node as MeshInstance3D
		if mi.mesh == null:
			continue
		if mi.material_override:
			mi.material_override = material_for(mi.material_override, false, cel)
			continue
		for i in mi.mesh.get_surface_count():
			var colored := _has_colors(mi.mesh, i)
			mi.set_surface_override_material(i, material_for(mi.get_active_material(i), colored, cel))


static func _has_colors(mesh: Mesh, surface: int) -> bool:
	if mesh is ArrayMesh:
		return (mesh as ArrayMesh).surface_get_format(surface) & Mesh.ARRAY_FORMAT_COLOR != 0
	return false


## Белая вспышка попадания (0..1) на всех сетках узла.
static func flash(root: Node, amount: float) -> void:
	for node in root.find_children("*", "MeshInstance3D", true, false):
		(node as MeshInstance3D).set_instance_shader_parameter("flash", amount)


## Простой мультяшный материал заданного цвета.
static func color(c: Color, cel := true) -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _shader
	m.set_shader_parameter("albedo", c)
	m.set_shader_parameter("cel", cel)
	return m
