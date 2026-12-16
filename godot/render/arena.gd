## Арена этапа G0: поле, река, мосты, башни и камера 60°. Без боя.
## Бой придёт в G1–G2 (docs/GODOT_MIGRATION.md).
extends Node3D

const TILT_DEG := 60.0
const MODELS := "res://assets/models/buildings/"

var _camera: Camera3D
var _towers: Array[Node3D] = []


func _ready() -> void:
	_build_light()
	_build_ground()
	_build_towers()
	_camera = Camera3D.new()
	_camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	_camera.rotation_degrees = Vector3(-TILT_DEG, 0, 0)
	_camera.position = Vector3(0, 40 * sin(deg_to_rad(TILT_DEG)), 40 * cos(deg_to_rad(TILT_DEG)) - 0.6)
	_camera.far = 200
	add_child(_camera)
	get_viewport().size_changed.connect(_fit_camera)
	_fit_camera()


## Кадр под экран: поле целиком по ширине и высоте с небольшим запасом (как fitCamera).
func _fit_camera() -> void:
	var size := get_viewport().get_visible_rect().size
	var aspect: float = size.x / maxf(size.y, 1.0)
	var need_h := ArenaGrid.HEIGHT * sin(deg_to_rad(TILT_DEG)) + 3.0 * cos(deg_to_rad(TILT_DEG)) + 1.0
	var need_w := ArenaGrid.WIDTH + 0.8
	_camera.keep_aspect = Camera3D.KEEP_HEIGHT
	_camera.size = maxf(need_h, need_w / aspect)


func _build_light() -> void:
	var env := WorldEnvironment.new()
	env.environment = Environment.new()
	env.environment.background_mode = Environment.BG_COLOR
	env.environment.background_color = Color("#6fae4a")
	env.environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.environment.ambient_light_color = Color("#cfe3ff")
	env.environment.ambient_light_energy = 0.55
	env.environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-55, -35, 0)
	sun.light_energy = 1.25
	sun.light_color = Color("#fff3dc")
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 60
	add_child(sun)


func _build_ground() -> void:
	var grid := ArenaGrid.new()
	var grass_a := _mat(Color("#7cc456"))
	var grass_b := _mat(Color("#74bb4f"))
	var river := _mat(Color("#3f9fd8"))
	var bridge := _mat(Color("#b98a57"))
	for row in ArenaGrid.HEIGHT:
		for col in ArenaGrid.WIDTH:
			var cell := Vector2i(col, row)
			var t := grid.terrain_at(cell)
			var box := MeshInstance3D.new()
			var mesh := BoxMesh.new()
			mesh.size = Vector3(ArenaGrid.CELL_SIZE, 0.2, ArenaGrid.CELL_SIZE)
			box.mesh = mesh
			var h := -0.1
			match t:
				"river":
					box.material_override = river
					h = -0.25
				"bridge":
					box.material_override = bridge
					h = -0.05
				"tower":
					box.material_override = grass_a
				_:
					box.material_override = grass_a if (row / 2) % 2 == 0 else grass_b
			box.position = ArenaGrid.sim_to_world(ArenaGrid.cell_center(cell), h)
			add_child(box)


func _build_towers() -> void:
	for slot in ArenaGrid.all_towers():
		_place_tower(slot, "blue" if slot["side"] == "player" else "red", slot["area"])


func _place_tower(slot: Dictionary, color: String, area: Rect2i) -> void:
	var file := "building_castle_%s.gltf" if slot["kind"] == "king" else "building_tower_A_%s.gltf"
	var scene: PackedScene = load(MODELS + color + "/" + file % color)
	var node := scene.instantiate() as Node3D
	var s := area.size.x * 0.55
	node.scale = Vector3(s, s, s)
	node.position = ArenaGrid.sim_to_world(ArenaGrid.rect_center(area))
	if color == "red":
		node.rotation_degrees.y = 180
	add_child(node)
	_towers.append(node)
	var base := MeshInstance3D.new()
	var plate := BoxMesh.new()
	plate.size = Vector3(area.size.x - 0.1, 0.12, area.size.y - 0.1)
	base.mesh = plate
	base.material_override = _mat(Color("#c9c1ad"))
	base.position = node.position + Vector3(0, -0.02, 0)
	add_child(base)


func _mat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = 0.9
	return m


## Разрушенные башни скрываются. Порядок башен тот же, что в ArenaGrid.all_towers().
func show_towers(sim: Simulation) -> void:
	for i in _towers.size():
		_towers[i].visible = sim.towers[i].hp > 0
