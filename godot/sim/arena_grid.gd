## Сетка арены, координаты и местность. Перенос src/shared/grid.ts (правила: docs/ARENA_GRID.md).
## Клетка — Vector2i(col, row): col 0 слева, row 0 внизу (сторона игрока).
## Точка симуляции — SimPos: (0,0) в центре, +y к противнику.
## Мир Godot: x = sim.x, z = -sim.y, y — высота.
class_name ArenaGrid
extends RefCounted

const WIDTH := 18
const HEIGHT := 32
const CELL_SIZE := 1.0
const RIVER_ROWS: Array[int] = [15, 16]
const BRIDGE_COLS: Array[int] = [3, 4, 13, 14]
const BONUS_ZONE_DEPTH := 4
const RIVER_START := 15
const RIVER_END := 16

## Башни игрока (снизу). Башни противника — зеркало по вертикали.
const PLAYER_TOWERS := [
	{"id": "king", "kind": "king", "lane": "", "area": Rect2i(7, 1, 4, 4)},
	{"id": "left", "kind": "side", "lane": "left", "area": Rect2i(2, 4, 3, 3)},
	{"id": "right", "kind": "side", "lane": "right", "area": Rect2i(13, 4, 3, 3)},
]

## Шесть башен: сначала игрока, потом противника. {id, kind, lane, side, area}.
var towers: Array = []
var _terrain: PackedStringArray


func _init() -> void:
	towers = all_towers()
	_terrain.resize(WIDTH * HEIGHT)
	_terrain.fill("ground")
	for row in RIVER_ROWS:
		for col in WIDTH:
			_terrain[row * WIDTH + col] = "bridge" if col in BRIDGE_COLS else "river"
	for t in towers:
		for c in rect_cells(t["area"]):
			_terrain[c.y * WIDTH + c.x] = "tower"


# ---------- Координаты ----------

static func is_cell_inside(cell: Vector2i) -> bool:
	return cell.x >= 0 and cell.y >= 0 and cell.x < WIDTH and cell.y < HEIGHT


static func is_inside_arena(pos: SimPos) -> bool:
	var half_w := WIDTH * CELL_SIZE / 2.0
	var half_h := HEIGHT * CELL_SIZE / 2.0
	return pos.x >= -half_w and pos.x <= half_w and pos.y >= -half_h and pos.y <= half_h


static func cell_center(cell: Vector2i) -> SimPos:
	return SimPos.new(
		(cell.x + 0.5 - WIDTH / 2.0) * CELL_SIZE, (cell.y + 0.5 - HEIGHT / 2.0) * CELL_SIZE
	)


## Клетка точки. Вне арены — Vector2i(-1, -1) (в TypeScript это null).
static func sim_to_cell(pos: SimPos) -> Vector2i:
	if not is_inside_arena(pos):
		return Vector2i(-1, -1)
	var col := mini(int(floor(pos.x / CELL_SIZE + WIDTH / 2.0)), WIDTH - 1)
	var row := mini(int(floor(pos.y / CELL_SIZE + HEIGHT / 2.0)), HEIGHT - 1)
	return Vector2i(col, row)


static func sim_to_world(pos: SimPos, height := 0.0) -> Vector3:
	return Vector3(pos.x, height, -pos.y)


static func rect_cells(rect: Rect2i) -> Array[Vector2i]:
	var cells: Array[Vector2i] = []
	for row in range(rect.position.y, rect.position.y + rect.size.y):
		for col in range(rect.position.x, rect.position.x + rect.size.x):
			cells.append(Vector2i(col, row))
	return cells


## Центр прямоугольника клеток: середина между центрами первой и последней клетки.
static func rect_center(rect: Rect2i) -> SimPos:
	var cells := rect_cells(rect)
	var first := cell_center(cells[0])
	var last := cell_center(cells[-1])
	return SimPos.new((first.x + last.x) / 2, (first.y + last.y) / 2)


static func building_footprint(anchor: Vector2i, size: int) -> Rect2i:
	return Rect2i(anchor.x, anchor.y, size, size)


static func mirror_row(row: int) -> int:
	return HEIGHT - 1 - row


static func all_towers() -> Array:
	var result := []
	for side in ["player", "enemy"]:
		for t in PLAYER_TOWERS:
			var area: Rect2i = t["area"]
			if side == "enemy":
				area.position.y = mirror_row(area.position.y + area.size.y - 1)
			result.append({"id": t["id"], "kind": t["kind"], "lane": t["lane"], "side": side, "area": area})
	return result


static func lane_of_col(col: int) -> String:
	return "left" if col < WIDTH / 2.0 else "right"


static func enemy_of(side: String) -> String:
	return "player" if side == "enemy" else "enemy"


# ---------- Местность и зоны ----------

func terrain_at(cell: Vector2i) -> String:
	if not is_cell_inside(cell):
		return "blocked"
	return _terrain[cell.y * WIDTH + cell.x]


func is_walkable(cell: Vector2i) -> bool:
	var t := terrain_at(cell)
	return t == "ground" or t == "bridge"


func is_own_half(cell: Vector2i, side: String) -> bool:
	return cell.y < RIVER_START if side == "player" else cell.y > RIVER_END


func is_bonus_zone(cell: Vector2i, side: String, opened: Dictionary) -> bool:
	if not opened.has(lane_of_col(cell.x)):
		return false
	if side == "player":
		return cell.y > RIVER_END and cell.y <= RIVER_END + BONUS_ZONE_DEPTH
	return cell.y < RIVER_START and cell.y >= RIVER_START - BONUS_ZONE_DEPTH


func can_place_unit_base(cell: Vector2i, side: String, opened: Dictionary) -> bool:
	if terrain_at(cell) != "ground":
		return false
	return is_own_half(cell, side) or is_bonus_zone(cell, side, opened)


func can_cast_spell(pos: SimPos) -> bool:
	return is_inside_arena(pos)
