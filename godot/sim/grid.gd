## Сетка арены и координаты. Перенос src/shared/grid.ts, правила в docs/ARENA_GRID.md.
## Симуляция: (x, y), +y к противнику. Мир Godot: x = sim.x, z = -sim.y, y — высота.
class_name Grid
extends RefCounted

const WIDTH := 18
const HEIGHT := 32
const CELL_SIZE := 1.0
const RIVER_ROWS: Array[int] = [15, 16]
const BRIDGE_COLS: Array[int] = [3, 4, 13, 14]
const BONUS_ZONE_DEPTH := 4

## Башни игрока (снизу). Башни противника — зеркало по вертикали.
const PLAYER_TOWERS := [
	{"id": "king", "kind": "king", "area": Rect2i(7, 1, 4, 4)},
	{"id": "left", "kind": "side", "lane": "left", "area": Rect2i(2, 4, 3, 3)},
	{"id": "right", "kind": "side", "lane": "right", "area": Rect2i(13, 4, 3, 3)},
]


static func is_cell_inside(cell: Vector2i) -> bool:
	return cell.x >= 0 and cell.y >= 0 and cell.x < WIDTH and cell.y < HEIGHT


static func cell_center(cell: Vector2i) -> Vector2:
	return Vector2(
		(cell.x + 0.5 - WIDTH / 2.0) * CELL_SIZE,
		(cell.y + 0.5 - HEIGHT / 2.0) * CELL_SIZE
	)


static func sim_to_world(pos: Vector2, height := 0.0) -> Vector3:
	return Vector3(pos.x, height, -pos.y)


static func world_to_sim(pos: Vector3) -> Vector2:
	return Vector2(pos.x, -pos.z)


## Площадь башни противника: зеркало площади игрока по вертикали.
static func mirror_rect(area: Rect2i) -> Rect2i:
	return Rect2i(area.position.x, HEIGHT - area.position.y - area.size.y, area.size.x, area.size.y)


## Центр прямоугольника клеток в координатах симуляции.
static func rect_center(area: Rect2i) -> Vector2:
	return Vector2(
		(area.position.x + area.size.x / 2.0 - WIDTH / 2.0) * CELL_SIZE,
		(area.position.y + area.size.y / 2.0 - HEIGHT / 2.0) * CELL_SIZE
	)


static func terrain(cell: Vector2i) -> String:
	if not is_cell_inside(cell):
		return "blocked"
	if cell.y in RIVER_ROWS:
		return "bridge" if cell.x in BRIDGE_COLS else "river"
	return "ground"
