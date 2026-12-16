## Местность одного матча: здания, толпа, разрушенные башни. Перенос BattleGrid
## и поиска пути из src/sim/navigation.ts.
class_name BattleGrid
extends ArenaGrid

var revision := 0
var crowd_revision := 0
var _occupied := {}
var _crowd := {}
var _cleared := {}
var _opened := {"player": {}, "enemy": {}}


func occupy(area: Rect2i, occupied: bool) -> void:
	for c in rect_cells(area):
		var key := c.y * WIDTH + c.x
		if occupied:
			_occupied[key] = true
		else:
			_occupied.erase(key)
	revision += 1


func set_crowd(cells: Dictionary) -> void:
	if cells.size() == _crowd.size():
		var same := true
		for k in cells:
			if not _crowd.has(k):
				same = false
				break
		if same:
			return
	_crowd = cells
	crowd_revision += 1


func crowded(cell: Vector2i) -> bool:
	return _crowd.has(cell.y * WIDTH + cell.x)


func opened_lanes(side: String) -> Dictionary:
	return _opened[side]


func can_place_unit(cell: Vector2i, side: String) -> bool:
	# Бойца можно поставить и на своих бойцов: они расступятся. Толпа мешает только зданиям.
	return can_place_unit_base(cell, side, _opened[side])


func can_place_building(anchor: Vector2i, size: int, side: String) -> bool:
	for c in rect_cells(building_footprint(anchor, size)):
		if not can_place_unit(c, side):
			return false
	for c in rect_cells(building_footprint(anchor, size)):
		if crowded(c):
			return false
	return true


func placement_cells(side: String) -> Array[Vector2i]:
	var cells: Array[Vector2i] = []
	for row in HEIGHT:
		for col in WIDTH:
			if can_place_unit(Vector2i(col, row), side):
				cells.append(Vector2i(col, row))
	return cells


## card — словарь карты из data/cards.json.
func can_play(card: Dictionary, pos: SimPos, side: String) -> bool:
	if card["type"] == "spell":
		return can_cast_spell(pos)
	var cell := sim_to_cell(pos)
	if cell.x < 0:
		return false
	if card["type"] == "unit":
		return can_place_unit(cell, side)
	return can_place_building(cell, int(card["building"]["size"]), side)


func destroy(slot: Dictionary) -> void:
	revision += 1
	if slot["kind"] == "side" and slot["lane"] != "":
		_opened[enemy_of(slot["side"])][slot["lane"]] = true
	for c in rect_cells(slot["area"]):
		_cleared[c.y * WIDTH + c.x] = true


func terrain_at(cell: Vector2i) -> String:
	var t := super.terrain_at(cell)
	var key := cell.y * WIDTH + cell.x
	if _occupied.has(key):
		return "blocked"
	if t == "tower" and _cleared.has(key):
		return "ground"
	return t


func standing(slot: Dictionary) -> bool:
	return terrain_at((slot["area"] as Rect2i).position) == "tower"


# ---------- Поиск пути ----------

static func neighbors(cell: Vector2i, forward: int) -> Array[Vector2i]:
	return [
		Vector2i(cell.x, cell.y + forward),
		Vector2i(cell.x - 1, cell.y),
		Vector2i(cell.x + 1, cell.y),
		Vector2i(cell.x, cell.y - forward),
	]


func path(start: Vector2i, goal: Vector2i, side: String) -> Array[Vector2i]:
	return path_to(start, func(c: Vector2i) -> bool: return c == goal, side)


## Поиск в ширину. Фиксированный порядок соседей разрешает ничьи.
func path_to(start: Vector2i, reached: Callable, side: String) -> Array[Vector2i]:
	var queue: Array[Vector2i] = [start]
	var parent := {}
	var seen := {start.y * WIDTH + start.x: true}
	var i := 0
	var forward := 1 if side == "player" else -1
	while i < queue.size():
		var cell := queue[i]
		i += 1
		if reached.call(cell):
			var result: Array[Vector2i] = []
			var p := cell
			while p != start:
				result.append(p)
				p = parent[p]
			result.reverse()
			return result
		for nxt in neighbors(cell, forward):
			var key := nxt.y * WIDTH + nxt.x
			if seen.has(key) or not is_walkable(nxt):
				continue
			seen[key] = true
			parent[nxt] = cell
			queue.append(nxt)
	return []


## Маршрут к ближайшей вражеской башне: {target: slot|null, building_id: int, points: Array[SimPos], next: int}.
func route(pos: SimPos, side: String, air := false) -> Dictionary:
	var start := sim_to_cell(pos)
	var direction := 1 if side == "player" else -1
	var enemy := enemy_of(side)
	var cells: Array[Vector2i] = []
	var from := start
	if not air and not is_own_half(start, enemy):
		var lane := lane_of_col(start.x)
		var col := -1
		for c in BRIDGE_COLS:
			if lane_of_col(c) == lane and (col < 0 or absi(c - start.x) < absi(col - start.x)):
				col = c
		var row := RIVER_END + 1 if direction == 1 else RIVER_START - 1
		var exit := Vector2i(col, row)
		var bridge_path: Array[Vector2i] = []
		if is_walkable(exit):
			bridge_path = path(start, exit, side)
		if bridge_path.size() > 0:
			from = exit
			cells.append_array(bridge_path)
	var origin: SimPos = pos if from == start else cell_center(from)
	var best_target = null
	var best_cell := Vector2i(-1, -1)
	var best_d := INF
	for t in towers:
		if t["side"] != enemy or not standing(t):
			continue
		for c in rect_cells(t["area"]):
			var d := SimPos.dist2(origin, cell_center(c))
			if d < best_d:
				best_d = d
				best_target = t
				best_cell = c
	if best_target == null:
		return {"target": null, "building_id": -1, "points": [], "next": 0}
	if air:
		return {"target": best_target, "building_id": -1, "points": [cell_center(best_cell)], "next": 0}
	var stop := Vector2i(-1, -1)
	var stop_d := INF
	for c in neighbors(best_cell, -direction):
		if not is_walkable(c):
			continue
		var d := SimPos.dist2(origin, cell_center(c))
		if d < stop_d:
			stop_d = d
			stop = c
	var has_stop := stop_d < INF
	var segment: Array[Vector2i] = []
	if has_stop:
		segment = path(from, stop, side)
	if segment.size() > 0:
		cells.append_array(segment)
	elif has_stop and stop == from:
		cells.append(stop)
	else:
		cells.append_array(approach(from, best_target["area"], side))
	var points := []
	for c in cells:
		points.append(cell_center(c))
	return {"target": best_target, "building_id": -1, "points": points, "next": 0}


## Путь до клетки рядом с прямоугольником.
func approach(start: Vector2i, area: Rect2i, side: String) -> Array[Vector2i]:
	var target_cells := rect_cells(area)
	var adjacent := func(c: Vector2i) -> bool:
		if not is_walkable(c):
			return false
		for t in target_cells:
			if absi(c.x - t.x) + absi(c.y - t.y) == 1:
				return true
		return false
	if adjacent.call(start):
		var only: Array[Vector2i] = [start]
		return only
	return path_to(start, adjacent, side)
