## Где можно ставить выбранную карту: подсветка клеток, прицел и круг дальности.
## Правила те же, что в браузере (src/render/arenaView.ts: placement, snap, setHovered).
class_name PlacementView
extends Node3D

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


func _refresh(grid: BattleGrid) -> void:
	if _card.is_empty() or _card["type"] == "spell":
		return
	if _revision == grid.revision and (_card["type"] != "building" or _crowd == grid.crowd_revision):
		return
	_revision = grid.revision
	_crowd = grid.crowd_revision
	_allowed.clear()
	for row in ArenaGrid.HEIGHT:
		for col in ArenaGrid.WIDTH:
			var c := Vector2i(col, row)
			if grid.can_play(_card, ArenaGrid.cell_center(c), _side):
				_allowed[c] = true
	_paint()


func _paint() -> void:
	_image.fill(Color.BLACK)
	for c in _allowed:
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
	if _ghost:
		_ghost.visible = spot != null
	if spot == null:
		return
	var world := ArenaGrid.sim_to_world(spot)
	match _card["type"]:
		"spell":
			var r: float = _card["spell"]["radius"]
			_show_range(world, r, Color("#ff7a2a"))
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
						offset = ArenaGrid.sim_to_world(SimPos.new(shift[0], shift[1]))
					actor.preview(f, offset)
			_ghost.position = world
		"building":
			var area := ArenaGrid.building_footprint(cell, int(_card["building"]["size"]))
			_show_range(ArenaGrid.sim_to_world(ArenaGrid.rect_center(area)), _card["building"]["attackRadius"], Color("#4f8cff"))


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
