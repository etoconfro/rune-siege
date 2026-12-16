## Боец на арене: модель, анимации, кольцо стороны и полоска здоровья.
## Как Actor в src/render/models.ts: ходьба, удар при новом ready_at, смерть.
class_name UnitActor
extends Node3D

const RatModel = preload("res://render/rat_model.gd")
const Sculpt = preload("res://render/sculpt.gd")
const UNIT_SIZE := 1.12
const SPECS := {
	"stone-golem": {"file": "stone-golem", "height": 2.9, "idle": "CharacterArmature|Idle", "walk": "CharacterArmature|Walk", "walk_speed": 0.75, "attack": "CharacterArmature|Punch", "death": "CharacterArmature|Death", "ring": 0.98, "scale": 1.2458},
	"rune-guard": {"file": "knight", "height": 2.25, "idle": "Idle", "walk": "Walking_A", "walk_speed": 1.0, "attack": "1H_Melee_Attack_Chop", "death": "Death_A", "ring": 0.72, "scale": 1.0217},
	"crossbowman": {"file": "rogue_hooded", "height": 2.15, "idle": "2H_Ranged_Aiming", "walk": "Walking_A", "walk_speed": 1.0, "attack": "2H_Ranged_Shoot", "death": "Death_A", "ring": 0.72, "scale": 1.0696},
	"fire-mage": {"file": "mage", "height": 2.2, "idle": "Idle", "walk": "Walking_A", "walk_speed": 1.0, "attack": "Spellcast_Shoot", "death": "Death_A", "ring": 0.72, "scale": 1.07, "hat": 0.8},
}
const HIDDEN := ["1H_Sword_Offhand", "2H_Sword", "Rectangle_Shield", "Spike_Shield", "Badge_Shield", "Knife_Offhand", "Knife", "Throwable", "1H_Crossbow", "Spellbook", "Spellbook_open", "1H_Wand"]
const SIDE_COLOR := {"player": Color("#3f7dff"), "enemy": Color("#ff4b3a")}

static var _scenes := {}
static var _bar_shader: Shader = preload("res://render/bar.gdshader")
static var _ring_shader: Shader = preload("res://render/ring.gdshader")

var id: int
var card_id: String
var side: String
var dead := false
var dead_time := 0.0
var _spec: Dictionary
var _model: Node3D
var _anim: AnimationPlayer
var _griffin: GriffinModel
var _rat: RatModel
var _pace := 0.0
var _ring: MeshInstance3D
var _landed := false
var _bar: MeshInstance3D
var _ready_at := 0
var _attacking := false
var _heading := 0.0
var _height := 1.0
var _last_hp := -1.0
var _flash := 0.0
var _flash_wait := 0.0
var _flash_due := 0.0
## Белая подсветка «сюда попадёт заклинание» (задаёт battle_view, 0 — нет).
var target_glow := 0.0
## Отлёт от взрыва огненной руны (только картинка).
var recoil := Recoil.new()
var _glowing := false


## Подготовить общие сетки до боя, чтобы первый призыв не задерживал кадр.
static func warm_up() -> void:
	if _scenes.has("stone-golem"):
		return
	for kind in ["rune-guard", "crossbowman", "fire-mage", "rat-pack", "griffin", "stone-golem"]:
		for team in ["player", "enemy"]:
			var actor := UnitActor.new()
			actor.setup(Fighter.unit(Cards.by_id(kind), 0, team, 0, SimPos.new(0, 0)), true)
			actor.free()


func preview(u: Fighter, offset: Vector3) -> void:
	setup(u, true)
	position = offset
	_model.rotation.y = _heading
	var ghost := ShaderMaterial.new()
	ghost.shader = preload("res://render/ghost.gdshader")
	ghost.render_priority = 3
	for mesh in _model.find_children("*", "MeshInstance3D", true, false):
		mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mesh.material_override = ghost


## Взрыв рядом: dx, dz — от центра взрыва к бойцу.
func blast(dx: float, dz: float) -> void:
	if _griffin:
		return
	recoil.blast(Time.get_ticks_msec() / 1000.0, dx, dz, card_id)


func _apply_recoil() -> void:
	var landed := recoil.update(Time.get_ticks_msec() / 1000.0)
	position += Vector3(recoil.x, 0, recoil.z)
	if recoil.tilt == 0.0 and recoil.lift == 0.0:
		_model.position = Vector3.ZERO
		_model.basis = Basis(Vector3.UP, _heading)
		return
	# Кувырок вокруг оси поперёк полёта, с опорой у пояса (как tumble в браузере).
	var angle := atan2(recoil.x, recoil.z)
	var axis := Vector3(cos(angle), 0, -sin(angle))
	var spin := Basis(axis, recoil.tilt)
	_model.basis = spin * Basis(Vector3.UP, _heading)
	var pivot := 0.4 if _rat else 0.95
	_model.position = spin * Vector3(0, -pivot, 0) + Vector3(0, pivot * (1.0 - 0.55 * absf(sin(recoil.tilt))) + recoil.lift, 0)
	if landed:
		Fx.dust(get_parent(), position, 0.72 if _rat else 1.25)


## «Призрак» смотрит туда, куда боец пойдёт (dir — направление в мире).
func face(dir: Vector3) -> void:
	if dir.length_squared() > 1e-6:
		_heading = atan2(dir.x, dir.z)
		_model.rotation.y = _heading


func setup(u: Fighter, preview_only := false) -> void:
	id = u.id
	card_id = u.card["id"]
	side = u.side
	_ready_at = u.ready_at
	_heading = 0.0 if side == "enemy" else PI
	if card_id == "rat-pack":
		_rat = RatModel.new()
		_rat.setup(SIDE_COLOR[side], u.member)
		_model = _rat
		_height = 1.02
		add_child(_model)
	elif card_id == "griffin":
		_griffin = GriffinModel.new()
		_griffin.setup(side)
		Toon.apply(_griffin)
		_model = _griffin
		_height = 1.9
		add_child(_model)
	else:
		_spec = SPECS[card_id]
		_model = _load_model(_spec["file"])
		add_child(_model)
		for name in HIDDEN:
			var n := _model.find_child(name, true, false)
			if n:
				n.visible = false
		# Сверху огромная шляпа мага закрывает всю фигуру — уменьшаем её.
		if _spec.has("hat"):
			var hat := _model.find_child("Mage_Hat", true, false) as Node3D
			hat.scale = Vector3.ONE * float(_spec["hat"])
			hat.position.y *= 1.2
		_anim = _model.find_children("*", "AnimationPlayer", true, false)[0]
		for a in [_spec["idle"], _spec["walk"]]:
			_anim.get_animation(a).loop_mode = Animation.LOOP_LINEAR
		_play(_spec["idle"])
		_height = _spec["height"] * UNIT_SIZE
		Toon.apply(_model)
	if preview_only:
		return
	var ring_size: float = _spec.get("ring", 0.46 if _rat else 0.78) * UNIT_SIZE * 2.0
	var ring := MeshInstance3D.new()
	_ring = ring
	var q := QuadMesh.new()
	q.size = Vector2(ring_size, ring_size)
	q.orientation = PlaneMesh.FACE_Y
	ring.mesh = q
	var rm := ShaderMaterial.new()
	rm.shader = _ring_shader
	ring.material_override = rm
	ring.set_instance_shader_parameter("tint", Color(SIDE_COLOR[side], 0.74))
	ring.set_instance_shader_parameter("foot", true)
	ring.position.y = 0.10
	ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(ring)
	_bar = MeshInstance3D.new()
	var bq := QuadMesh.new()
	bq.size = Vector2(1.7, 0.36) if not _rat else Vector2(1.1, 0.3)
	_bar.mesh = bq
	var bm := ShaderMaterial.new()
	bm.shader = _bar_shader
	bm.render_priority = 10
	_bar.material_override = bm
	_bar.set_instance_shader_parameter("aspect", bq.size.x/bq.size.y)
	_bar.set_instance_shader_parameter("tint", SIDE_COLOR[side].lightened(0.15))
	_bar.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_bar.position.y = _height + (1.36 if _rat else 1.4)
	_bar.visible = false
	add_child(_bar)


## Модель в нужном росте. Масштаб («scale» в SPECS) измерен по позе скелета при обычной
## отрисовке: рост = height × UNIT_SIZE. В режиме без окна поза не считается, поэтому числа записаны.
func _load_model(file: String) -> Node3D:
	if not _scenes.has(file):
		_scenes[file] = load("res://assets/models/units/%s.glb" % file)
	var root: Node3D = _scenes[file].instantiate()
	var holder := Node3D.new()
	holder.add_child(root)
	root.scale = Vector3.ONE * float(_spec["scale"])
	return holder


static func _relative(node: Node3D, root: Node3D) -> Transform3D:
	var t := Transform3D.IDENTITY
	var n: Node = node
	while n != root and n is Node3D:
		t = (n as Node3D).transform * t
		n = n.get_parent()
	return t


func _play(name: String, once_duration := 0.0) -> void:
	if _anim == null:
		return
	if _anim.current_animation == name and once_duration == 0.0:
		return
	_anim.play(name, 0.085 if once_duration > 0 else 0.18)
	if once_duration > 0.0:
		var length := _anim.get_animation(name).length
		_anim.speed_scale = length / once_duration
	else:
		_anim.speed_scale = 1.0


## Каждый кадр: позиция (уже сглаженная), движение и атака из симуляции.
func sync(u: Fighter, world: Vector3, moving: bool, face_to: Vector3, delta: float, now_tick: int, fraction := 0.0, speed := -1.0) -> void:
	position = world
	var dir := face_to - world
	dir.y = 0
	if dir.length() > 0.001:
		var want := atan2(dir.x, dir.z)
		var rate := 16.0 if card_id == "stone-golem" else 26.0
		_heading = lerp_angle(_heading, want, 1.0 - exp(-delta * rate))
		if absf(angle_difference(_heading, want)) < 0.012:
			_heading = want
	_model.rotation.y = _heading
	if not _griffin and _landed:
		_apply_recoil()
	if _last_hp >= 0 and u.hp < _last_hp:
		if _flash_wait > 0.0:
			_flash_due = _flash_wait
		else:
			_flash = 1.0
	_flash_wait = 0.0
	_last_hp = u.hp
	if _flash_due > 0.0:
		_flash_due -= delta
		if _flash_due <= 0.0:
			_flash = 1.0
	if _flash > 0.0:
		_flash = maxf(0.0, _flash - delta * 7.0)
		Toon.flash(_model, maxf(_flash, target_glow))
	elif target_glow > 0.0 or _glowing:
		Toon.flash(_model, target_glow)
	_glowing = target_glow > 0.0
	_bar.visible = u.hp < u.max_hp
	# При взгляде сверху крылья на взмахе и голова наклонившегося голема
	# выступают за обычный силуэт в разных направлениях.
	if _griffin:
		_bar.position.y = GriffinModel.ALTITUDE + 3.2 + 2.0 * maxf(-cos(_heading), 0.0)
	elif card_id == "stone-golem":
		_bar.position.y = _height + 1.44 + 1.64 * maxf(cos(_heading), 0.0)
	_bar.set_instance_shader_parameter("fill", u.hp / u.max_hp)
	if not _landed or now_tick <= u.deploy_until:
		_arrive(u, now_tick + fraction)
	var target_speed := u.speed if speed < 0 else minf(speed, u.speed * 1.45)
	_pace = lerpf(_pace, target_speed if moving else 0.0, 1.0 - exp(-22.0*delta))
	if _rat:
		_rat.animate(delta, _pace, u.ready_at > _ready_at)
		_ready_at = u.ready_at
		return
	if _griffin:
		_griffin.animate(delta, moving, u.ready_at > _ready_at)
		_ready_at = u.ready_at
		return
	if u.ready_at > _ready_at:
		_ready_at = u.ready_at
		_attacking = true
		_play(_spec["attack"], minf(0.65, _anim.get_animation(_spec["attack"]).length))
	elif not _attacking or not _anim.is_playing() or (moving and _anim.current_animation_position > 0.28):
		_attacking = false
		var walking := _pace > u.speed * 0.16
		_play(_spec["walk"] if walking else _spec["idle"])
		if walking:
			_anim.speed_scale = clampf(_pace / _spec["walk_speed"], 0.24, 1.65)


## Удар ближнего боя: вспышку от потери здоровья показать через wait секунд,
## когда оружие в анимации дойдёт до цели.
func hold_flash(wait: float) -> void:
	_flash_wait = wait


## Сначала падает только модель. Круг и полоска остаются на своих местах.
func _arrive(u: Fighter, tick: float) -> void:
	var remaining := maxf(0.0, u.deploy_until - tick)
	var age := (u.deploy_ticks - remaining) / SimCore.TICK_RATE
	var flight := 0.20 if card_id != "stone-golem" else 0.26
	var altitude := GriffinModel.ALTITUDE if _griffin else 0.0
	_ring.set_instance_shader_parameter("ready", 1.0 - remaining / maxf(1, u.deploy_ticks))
	if remaining == 0 or age > flight + 0.24:
		_model.position.y = altitude
		_model.scale = Vector3.ONE
		_landed = true
		return
	var fall := clampf(age / flight, 0, 1)
	var height := minf(2.8, _height * 1.05)
	_model.position.y = altitude + (1.0 - fall * fall) * height
	var impact := age - flight
	if impact < 0:
		_model.scale = Vector3(0.96, 1.08, 0.96)
		return
	if not _landed:
		_landed = true
		var radius := clampf(u.radius * 1.35, 0.5, 1.5)
		Fx.dust(get_parent(), position, radius)
		if u.member == 0:
			Fx.summon(get_parent(), position, SIDE_COLOR[side], maxf(radius, 1.1))
	var squash := 0.23 * sin(impact * 35) * exp(-13 * impact)
	_model.scale = Vector3(1.0 + squash, 1.0 - 1.6 * squash, 1.0 + squash)


func die() -> void:
	_ring.hide()
	_model.scale = Vector3.ONE
	_model.position.y = GriffinModel.ALTITUDE if _griffin else 0.0
	dead = true
	_bar.visible = false
	if _griffin:
		_griffin.die()
	elif _anim:
		_play(_spec["death"], 0.9)


## Тело лежит секунду, потом уходит в землю.
func update_death(delta: float) -> bool:
	dead_time += delta
	if _rat:
		_rat.fall(dead_time)
	if _griffin:
		_griffin.update_death(delta)
	if dead_time > 1.0:
		position.y -= delta * 1.5
	return dead_time > 1.8
