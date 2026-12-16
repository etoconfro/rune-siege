## Живой воздух арены: тёплые пылинки и пух в солнечном свете, листья с деревьев по
## краям поля, искорки на воде реки. Только картинка, дешёвые частицы на процессоре.
class_name Ambience
extends Node3D

var _leaf: ImageTexture


func _ready() -> void:
	_leaf = _leaf_texture()
	add_child(_motes())
	for x in [-11.0, 11.0]:
		add_child(_leaves(x))
	add_child(_glints())


## Лист: вытянутый овал с прожилкой, белый (цвет задают частицы).
static func _leaf_texture() -> ImageTexture:
	var img := Image.create(32, 32, false, Image.FORMAT_RGBA8)
	for y in 32:
		for x in 32:
			var u := (x - 15.5) / 15.5
			var v := (y - 15.5) / 15.5
			var d := u * u / 0.16 + v * v
			var a := clampf((1.0 - d) * 6.0, 0.0, 1.0)
			var shade := 0.85 + 0.15 * v
			if absf(u) < 0.06 and absf(v) < 0.85:
				shade *= 0.7
			img.set_pixel(x, y, Color(shade, shade, shade, a))
	return ImageTexture.create_from_image(img)


## Пылинки и пух: медленно плывут по ветру над всем полем и мерцают.
func _motes() -> CPUParticles3D:
	var p := _base(48, 9.0)
	p.mesh = _quad(0.16)
	p.material_override = Fx.sprite_material("glow", true)
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	p.emission_box_extents = Vector3(11, 1.8, 17)
	p.position = Vector3(0, 2.2, 0)
	p.direction = Vector3(1, 0.15, -0.3)
	p.spread = 40
	p.initial_velocity_min = 0.12
	p.initial_velocity_max = 0.35
	p.gravity = Vector3(0.05, 0.02, 0)
	p.scale_amount_min = 0.5
	p.scale_amount_max = 1.3
	var warm := Color("#fff2c4")
	p.color_ramp = Fx._ramp([Color(warm, 0), Color(warm, 0.55), Color(warm, 0.25), Color(warm, 0.6), Color(warm, 0)])
	return p


## Листья падают с деревьев у края поля, кружась.
func _leaves(x: float) -> CPUParticles3D:
	var p := _base(7, 7.0)
	p.mesh = _quad(0.3)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	m.vertex_color_use_as_albedo = true
	m.albedo_texture = _leaf
	m.disable_receive_shadows = true
	p.material_override = m
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	p.emission_box_extents = Vector3(0.8, 0.5, 16)
	p.position = Vector3(x, 4.0, 0)
	p.direction = Vector3(-signf(x), 0, 0)
	p.spread = 25
	p.initial_velocity_min = 0.3
	p.initial_velocity_max = 0.7
	p.gravity = Vector3(0, -0.45, 0)
	p.angle_min = 0
	p.angle_max = 360
	p.angular_velocity_min = -90
	p.angular_velocity_max = 90
	p.scale_amount_min = 0.7
	p.scale_amount_max = 1.2
	p.color_ramp = Fx._ramp([Color("#9ed36a", 0), Color("#9ed36a", 1), Color("#d8c75a", 1), Color("#d8c75a", 0)])
	return p


## Искорки на воде: короткие звёздочки вспыхивают и гаснут по всей реке.
func _glints() -> CPUParticles3D:
	var p := _base(14, 0.7)
	p.mesh = _quad(0.34)
	p.material_override = Fx.sprite_material("glow", true)
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	p.emission_box_extents = Vector3(10, 0.02, 0.75)
	p.position = Vector3(0, -0.1, 0)
	p.gravity = Vector3.ZERO
	p.scale_amount_curve = Fx._curve([Vector2(0, 0), Vector2(0.4, 1), Vector2(1, 0)])
	p.color = Color(1, 1, 1, 0.8)
	return p


func _base(amount: int, life: float) -> CPUParticles3D:
	var p := CPUParticles3D.new()
	p.amount = amount
	p.lifetime = life
	# Сразу все частицы живые: на Mobile ещё не родившиеся рисуются чёрными.
	p.preprocess = life
	p.local_coords = false
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return p


func _quad(size: float) -> QuadMesh:
	var q := QuadMesh.new()
	q.size = Vector2.ONE * size
	return q
