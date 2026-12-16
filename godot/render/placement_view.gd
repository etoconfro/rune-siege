## Где можно ставить выбранную карту: своя территория, «призрак» бойца, круг дальности.
## Для заклинания — белый круг и список целей (targets), которые подсвечивают арена и бойцы.
## Правила те же, что в браузере (src/render/arenaView.ts: placement, snap, setHovered).
class_name PlacementView
extends Node3D

const GHOST_SPREAD := 1.6

var _ghost: Node3D
var _pointer: SimPos
var _plane := MeshInstance3D.new()
var _image := Image.create(ArenaGrid.WIDTH, ArenaGrid.HEIGHT, false, Image.FORMAT_RGB8)
var _texture: ImageTexture
var _material := ShaderMaterial.new()
var _aim := MeshInstance3D.new()
var _range := MeshInstance3D.new()
var _card: Dictionary = {}
var _side := "player"
var _allowed := {}
var _revision := -1
var _crowd := -1
var _hover := Vector2i(-1, -1)
var _territory := {}
var _spot: SimPos
## Бой, по которому ищутся цели заклинания (задаёт интерфейс перед select).
var sim: Simulation
## Кого заденет заклинание: id бойцов и зданий, "tower_<номер>" для башен.
var targets := {}


func _ready() -> void:
	var q := PlaneMesh.new()
	q.size = Vector2(ArenaGrid.WIDTH, ArenaGrid.HEIGHT)
	_plane.mesh = q
	_plane.position.y = 0.03
	_material.shader = preload("res://render/placement.gdshader")
	_texture = ImageTexture.create_from_image(_image)
	_material.set_shader_parameter("mask", _texture)
	_plane.material_override = _material
	_plane.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_plane)
	for n in [_aim, _range]:
		var m := QuadMesh.new()
		m.orientation = PlaneMesh.FACE_Y
		m.size = Vector2(2, 2)
		n.mesh = m
		var mat := ShaderMaterial.new()
		mat.shader = preload("res://render/target.gdshader")
		mat.render_priority = 2
		n.material_override = mat
		n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(n)
	_aim.set_instance_shader_parameter("tint", Color("#fff3a0"))
	_aim.position.y = 0.06
	_range.position.y = 0.05
	visible = false


## Выбрать карту (пустой словарь — снять выбор).
func select(card: Dictionary, side: String) -> void:
	if _ghost:
		_ghost.queue_free()
		_ghost = null
	_pointer = null
	_card = card
	_side = side
	_revision = -1
	_hover = Vector2i(-1, -1)
	visible = not card.is_empty()
	_plane.visible = visible and card["type"] != "spell"
	_image.fill(Color.BLACK)
	_texture.update(_image)
	_aim.visible = false
	_range.visible = false
	_spot = null
	targets.clear()


func _refresh(grid: BattleGrid) -> void:
	if _card.is_empty() or _card["type"] == "spell":
		return
	if _revision == grid.revision and (_card["type"] != "building" or _crowd == grid.crowd_revision):
		return
	_revision = grid.revision
	_crowd = grid.crowd_revision
	_allowed.clear()
	_territory.clear()
	var opened := grid.opened_lanes(_side)
	for row in ArenaGrid.HEIGHT:
		for col in ArenaGrid.WIDTH:
			var c := Vector2i(col, row)
			if grid.can_play(_card, ArenaGrid.cell_center(c), _side):
				_allowed[c] = true
			# Рисуем только территорию: свою половину и открытый проход за упавшей
			# башней. Башни, здания и бойцы на ней не закрашиваются.
			if grid.is_own_half(c, _side) or grid.is_bonus_zone(c, _side, opened):
				_territory[c] = true
	_paint()


func _paint() -> void:
	_image.fill(Color.BLACK)
	for c in _territory:
		_image.set_pixel(c.x, ArenaGrid.HEIGHT - 1 - c.y, Color(1, 0, 0))
	if _hover.x >= 0 and _card["type"] == "building":
		var size := int(_card["building"]["size"])
		for c in ArenaGrid.rect_cells(ArenaGrid.building_footprint(_hover, size)):
			if ArenaGrid.is_cell_inside(c):
				_image.set_pixel(c.x, ArenaGrid.HEIGHT - 1 - c.y, Color(1, 1, 0))
	_texture.update(_image)


## Куда встанет карта, если отпустить её над точкой p. Если там нельзя — ближайшая
## разрешённая клетка (бойцы и здания встают ровно по клеткам). null — некуда.
func snap(grid: BattleGrid, p: SimPos) -> SimPos:
	_refresh(grid)
	var cell := ArenaGrid.sim_to_cell(p)
	if cell.x < 0:
		return null
	if _card["type"] == "spell" or _allowed.has(cell):
		return ArenaGrid.cell_center(cell)
	var best: SimPos = null
	var best_d := INF
	for c in _allowed:
		var center := ArenaGrid.cell_center(c)
		var d := SimPos.dist2(center, p)
		if d < best_d:
			best_d = d
			best = center
	return best


## Палец над полем: подсветить клетку и показать прицел. null — палец не над полем.
func hover(grid: BattleGrid, p: SimPos) -> void:
	_pointer = p
	_refresh(grid)
	var spot: SimPos = snap(grid, p) if p != null else null
	var cell := ArenaGrid.sim_to_cell(spot) if spot != null else Vector2i(-1, -1)
	if cell != _hover:
		_hover = cell
		_paint()
	_aim.visible = false
	_range.visible = false
	_spot = spot
	targets.clear()
	if _ghost:
		_ghost.visible = spot != null
	if spot == null:
		return
	var world := ArenaGrid.sim_to_world(spot)
	match _card["type"]:
		"spell":
			var r: float = _card["spell"]["radius"]
			_show_range(world, r, Color(1, 1, 1, 0.95))
			_find_targets()
		"unit":
			var s: float = 0.95 if _card["count"] > 1 else _card["unit"]["radius"] * 1.8
			_aim.scale = Vector3.ONE * s
			_aim.position = Vector3(world.x, 0.06, world.z)
			_aim.visible = true
			if not _ghost:
				_ghost = Node3D.new()
				add_child(_ghost)
				for i in int(_card["count"]):
					var f := Fighter.unit(_card, i, _side, i, spot)
					var actor := UnitActor.new()
					_ghost.add_child(actor)
					var offset := Vector3.ZERO
					if _card["count"] > 1:
						var shift: Array = Simulation.FORMATION[i % Simulation.FORMATION.size()]
						# В первом же тике бой расталкивает своих бойцов примерно в 1,6 раза
						# шире строя: «призрак» сразу показывает, как они встанут.
						offset = ArenaGrid.sim_to_world(SimPos.new(shift[0] * GHOST_SPREAD, shift[1] * GHOST_SPREAD))
					actor.preview(f, offset)
			_ghost.position = world
			for actor in _ghost.get_children():
				actor.face(_heading_goal(world + actor.position) - (world + actor.position))
		"building":
			var area := ArenaGrid.building_footprint(cell, int(_card["building"]["size"]))
			var center := ArenaGrid.sim_to_world(ArenaGrid.rect_center(area))
			if not _ghost:
				_ghost = _building_ghost()
				add_child(_ghost)
			_ghost.position = Vector3(center.x, 0, center.z)
			_show_range(ArenaGrid.sim_to_world(ArenaGrid.rect_center(area)), _card["building"]["attackRadius"], Color("#4f8cff"))


## Полупрозрачный обелиск в точке постановки — тем же «призрачным» материалом, что у бойцов.
func _building_ghost() -> Node3D:
	var model: Node3D = preload("res://art/obelisk.glb").instantiate()
	var ghost := ShaderMaterial.new()
	ghost.shader = preload("res://render/ghost.gdshader")
	ghost.render_priority = 3
	for mesh in model.find_children("*", "MeshInstance3D", true, false):
		mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mesh.material_override = ghost
	return model


## Куда боец пойдёт сразу после постановки: со своей половины — к ближайшему мосту,
## с чужой — прямо вперёд. Нужно, чтобы «призрак» стоял так же, как встанет боец.
func _heading_goal(at: Vector3) -> Vector3:
	var forward := -1.0 if _side == "player" else 1.0
	if at.z * forward < -1.5:
		return Vector3(5.0 if at.x >= 0 else -5.0, 0, 0)
	return at + Vector3(0, 0, forward * 3.0)


## Цели заклинания в круге: те же правила, что при взрыве в Simulation.
func _find_targets() -> void:
	targets.clear()
	if sim == null or _spot == null or _card.is_empty() or _card["type"] != "spell":
		return
	var r: float = _card["spell"]["radius"]
	for i in sim.towers.size():
		var t: Fighter = sim.towers[i]
		if t.side != _side and t.hp > 0 and t.in_radius(_spot, r):
			targets["tower_%d" % i] = true
	for u in sim.units:
		if u.side != _side and u.hp > 0 and u.in_radius(_spot, r):
			targets[u.id] = true
	for b in sim.buildings:
		if b.side != _side and b.hp > 0 and b.in_radius(_spot, r):
			targets[b.id] = true


## Бойцы ходят и под неподвижным пальцем — цели пересчитываем каждый кадр.
func _process(_delta: float) -> void:
	if _spot != null and not _card.is_empty() and _card["type"] == "spell":
		_find_targets()


## Пульс белой подсветки цели: 0 — не цель.
func glow(key) -> float:
	if not targets.has(key):
		return 0.0
	return 0.42 + 0.14 * sin(Time.get_ticks_msec() * 0.009)


func _show_range(world: Vector3, r: float, tint: Color) -> void:
	_range.scale = Vector3.ONE * r
	_range.position = Vector3(world.x, 0.05, world.z)
	_range.set_instance_shader_parameter("tint", tint)
	_range.visible = true


## Здания и толпа двигают границу даже при неподвижном пальце.
func refresh_selection(grid: BattleGrid) -> void:
	if _card.is_empty() or _card["type"] == "spell":
		return
	if _revision != grid.revision or (_card["type"] == "building" and _crowd != grid.crowd_revision):
		hover(grid, _pointer)
