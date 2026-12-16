## Бой целиком: команды, движение, атаки, снаряды, руны, здания. Перенос src/sim/units.ts
## и src/sim/combat.ts. Порядок действий тот же, что в TypeScript, — иначе реплеи разойдутся.
class_name Simulation
extends RefCounted

## Расстояние от центра клетки здания до её края.
const STRUCTURE_EDGE := 0.5
## Направления для бойцов в одной точке: без sin, одинаково на любой машине.
const SPREAD := [[1.0, 0.0], [0.7071, 0.7071], [0.0, 1.0], [-0.7071, 0.7071], [-1.0, 0.0], [-0.7071, -0.7071], [0.0, -1.0], [0.7071, -0.7071]]
## Строй своры: бойцы появляются рядом, а не в одной точке.
const FORMATION := [[-0.26, -0.26], [0.26, -0.26], [-0.26, 0.26], [0.26, 0.26]]

var grid := BattleGrid.new()
var match_state := MatchState.new()
var players := {}
var towers: Array = []
## Бойцы по возрастанию id.
var units: Array = []
## Здания по возрастанию id.
var buildings: Array = []
## Руны в полёте: {id, side, pos, detonate_at, effect}.
var spells: Array = []
## Снаряды: {id, source, target, from, fired_at, impact_at, damage}.
var projectiles: Array = []
## События последнего тика — для графики.
var events: Array = []

var _instant_deploy := false
var _next_id := 1
var _next_shot_id := 1
var _targets: Array = []


## instant_deploy — бойцы готовы сразу (только для тестов).
func _init(seed := 36, instant_deploy := false) -> void:
	_instant_deploy = instant_deploy
	var random := SeededRandom.new(seed)
	var deck := Cards.match_deck(random)
	players = {"player": PlayerCards.new(random, deck), "enemy": PlayerCards.new(random, deck)}
	for slot in grid.towers:
		towers.append(Fighter.tower(slot, _next_id))
		_next_id += 1


func tick_number() -> int:
	return match_state.tick


# ---------- Общие правила боя (combat.ts) ----------

## Дальность от края до края: зазор между телами + радиусы.
static func reach(attacker: Fighter, target_radius: float) -> float:
	return attacker.attack_radius + attacker.radius + target_radius


static func nearest_enemy(fighter: Fighter, candidates: Array, r: float) -> Fighter:
	var best: Fighter = null
	var limit := r * r
	for u in candidates:
		if u.hp <= 0 or u.side == fighter.side or not fighter.can_hit(u.movement):
			continue
		var d := SimPos.dist2(fighter.pos, u.pos)
		if d > limit or (d == limit and best != null and u.id > best.id):
			continue
		best = u
		limit = d
	return best


static func flight_ticks(from: SimPos, to: SimPos, spd: float) -> int:
	return maxi(1, int(ceil((sqrt(SimPos.dist2(from, to)) * SimCore.TICK_RATE) / spd)))


# ---------- Тик ----------

## commands — массив словарей {tick, side, hand_index, pos: SimPos}.
func tick(commands: Array = []) -> void:
	events.clear()
	if match_state.result != "":
		return
	for command in commands:
		var side: String = command["side"]
		var hand_index: int = command["hand_index"]
		var pos: SimPos = command["pos"]
		if command["tick"] != tick_number():
			continue
		var player: PlayerCards = players[side]
		if hand_index < 0 or hand_index >= player.hand.size():
			continue
		var selected: Dictionary = player.hand[hand_index]
		# Карта встаёт всегда: если место нельзя, берём ближайшую разрешённую клетку.
		if not grid.can_play(selected, pos, side):
			var near := _nearest_playable(selected, pos, side)
			if near == null:
				continue
			pos = near
		var card := player.play(hand_index)
		if card.is_empty():
			continue
		if card["type"] == "spell":
			spells.append({
				"id": _take_id(), "side": side, "pos": pos, "effect": card["spell"],
				"detonate_at": tick_number() + SimCore.seconds_to_ticks(card["spell"]["delaySeconds"]),
			})
		else:
			var cell := ArenaGrid.sim_to_cell(pos)
			if card["type"] == "building":
				buildings.append(Fighter.building(grid, card, _take_id(), side, cell, tick_number()))
			else:
				_summon(card, side, ArenaGrid.cell_center(cell))
			_update_crowd()
	_targets = units.filter(func(u): return not (u.deploy_until > tick_number()))
	for t in towers:
		if t.enabled:
			_shoot(t)
	# Два массива упорядочены по id. Объединяем ходы без пересортировки.
	var i := 0
	for u in units:
		while i < buildings.size() and buildings[i].id < u.id:
			_shoot(buildings[i])
			i += 1
		if u.hp > 0:
			_act(u)
		if match_state.result != "":
			break
	if match_state.result == "":
		while i < buildings.size():
			_shoot(buildings[i])
			i += 1
		_separate()
		_end_of_tick()
	buildings = buildings.filter(func(b): return b.hp > 0)
	units = units.filter(func(u): return u.hp > 0)
	_update_crowd()
	if match_state.result == "":
		players["player"].regenerate(match_state.double_mana())
		players["enemy"].regenerate(match_state.double_mana())
	match_state.finish_tick(towers)


func _take_id() -> int:
	_next_id += 1
	return _next_id - 1


func _summon(card: Dictionary, side: String, center: SimPos) -> void:
	var count := int(card["count"])
	var deploy := 0 if _instant_deploy else SimCore.seconds_to_ticks(card["unit"]["deploySeconds"])
	for member in count:
		var shift: Array = FORMATION[member % FORMATION.size()] if count > 1 else [0.0, 0.0]
		var spot := SimPos.new(center.x + shift[0], center.y + shift[1])
		var origin := spot if _walkable(spot) else center
		var u := Fighter.unit(card, _take_id(), side, member, origin)
		u.deploy_until = tick_number() + deploy
		u.deploy_ticks = deploy
		u.revision = grid.revision
		u.plan = grid.route(origin, side, u.movement == "air")
		units.append(u)


## Центр ближайшей клетки, куда карту можно сыграть. Перебор по порядку.
func _nearest_playable(card: Dictionary, pos: SimPos, side: String) -> SimPos:
	if card["type"] == "spell":
		return null
	var best: SimPos = null
	var best_d := INF
	for row in ArenaGrid.HEIGHT:
		for col in ArenaGrid.WIDTH:
			var center := ArenaGrid.cell_center(Vector2i(col, row))
			var d := SimPos.dist2(center, pos)
			if d < best_d and grid.can_play(card, center, side):
				best_d = d
				best = center
	return best


func _walkable(pos: SimPos) -> bool:
	var cell := ArenaGrid.sim_to_cell(pos)
	return cell.x >= 0 and ArenaGrid.is_cell_inside(cell) and grid.is_walkable(cell)


## Бойцы не стоят друг в друге: пересекающиеся круги расталкиваются.
func _separate() -> void:
	for ai in units.size():
		var a: Fighter = units[ai]
		if a.hp <= 0:
			continue
		for bi in range(ai + 1, units.size()):
			var b: Fighter = units[bi]
			if b.hp <= 0 or a.movement != b.movement:
				continue
			var min_d := a.radius + b.radius
			var dx := b.pos.x - a.pos.x
			var dy := b.pos.y - a.pos.y
			var d2 := dx * dx + dy * dy
			if d2 >= min_d * min_d:
				continue
			var d := sqrt(d2)
			if d < 1e-6:
				var dir: Array = SPREAD[(a.id + b.id) % SPREAD.size()]
				dx = dir[0]
				dy = dir[1]
			else:
				dx /= d
				dy /= d
			if absf(dy) > 0.7:
				var lateral := b.pos.x - a.pos.x
				var s: float = signf(lateral) if absf(lateral) > 0.05 else (1.0 if (a.id + b.id) % 2 else -1.0)
				dx += s * 0.8 * absf(dy)
				var n := sqrt(dx * dx + dy * dy)
				dx /= n
				dy /= n
			elif a.side == b.side and absf(dx) > 0.7:
				var forward := 1.0 if a.side == "player" else -1.0
				dy -= forward * 0.8 * absf(dx)
				var n := sqrt(dx * dx + dy * dy)
				dx /= n
				dy /= n
			var push := (min_d - d) * 0.5
			var ma := a.radius * a.radius
			var mb := b.radius * b.radius
			_nudge(a, -dx * push * (mb / (ma + mb)), -dy * push * (mb / (ma + mb)))
			_nudge(b, dx * push * (ma / (ma + mb)), dy * push * (ma / (ma + mb)))


func _nudge(u: Fighter, dx: float, dy: float) -> void:
	var p := SimPos.new(u.pos.x + dx, u.pos.y + dy)
	var ok := ArenaGrid.sim_to_cell(p).x >= 0 if u.movement == "air" else _walkable(p)
	if ok:
		u.pos = p


## Клетки под наземными бойцами закрыты для новых карт.
func _update_crowd() -> void:
	var cells := {}
	for u in units:
		if u.hp <= 0 or u.movement != "ground":
			continue
		var r: float = u.radius * 0.7
		for o in [[0.0, 0.0], [-r, -r], [r, -r], [-r, r], [r, r]]:
			var cell := ArenaGrid.sim_to_cell(SimPos.new(u.pos.x + o[0], u.pos.y + o[1]))
			if cell.x >= 0:
				cells[cell.y * ArenaGrid.WIDTH + cell.x] = true
	grid.set_crowd(cells)


func _shoot(source: Fighter) -> void:
	if source.hp <= 0 or source.ready_at > tick_number():
		return
	var enemy := nearest_enemy(source, _targets, source.attack_radius)
	if enemy != null:
		_attack(source, enemy)


func _attack(source: Fighter, target: Fighter) -> void:
	if source.ready_at > tick_number():
		return
	source.ready_at = tick_number() + source.cooldown_ticks
	if source.has_projectile:
		var fired_at := tick_number() + 1
		var shot := {
			"id": _next_shot_id, "source": source, "target": target, "from": source.pos,
			"damage": source.damage, "fired_at": fired_at,
			"impact_at": fired_at + flight_ticks(source.pos, target.pos, source.projectile_speed),
		}
		_next_shot_id += 1
		projectiles.append(shot)
		events.append({"type": "shot", "shot": shot})
	elif source.kind == "unit":
		_damage(target, source.damage)
		events.append({"type": "melee", "source": source, "target": target, "lethal": target.hp == 0})


func _damage(target: Fighter, amount: float) -> void:
	target.hp = maxf(0.0, target.hp - amount)
	if target.is_structure():
		_hit_structure(target)


func _impacts(now: int) -> void:
	var live := 0
	for shot in projectiles:
		if shot["target"].hp == 0:
			continue
		if shot["impact_at"] > now:
			projectiles[live] = shot
			live += 1
			continue
		_damage(shot["target"], shot["damage"])
		events.append({"type": "impact", "shot": shot, "lethal": shot["target"].hp == 0})
		if shot["source"].splash_radius > 0.0:
			_splash(shot, shot["source"].splash_radius)
		if match_state.result != "":
			break
	projectiles.resize(live)


## Огненный шар задевает врагов рядом с целью: бойцов и здания, но не башни.
func _splash(shot: Dictionary, r: float) -> void:
	var source: Fighter = shot["source"]
	var target: Fighter = shot["target"]
	var hit := []
	for u in units:
		if u != target and u.hp != 0 and u.side != source.side and source.can_hit(u.movement) and u.in_radius(target.pos, r):
			hit.append(u)
	for b in buildings:
		if b != target and b.hp != 0 and b.side != source.side and source.can_hit("ground") and b.in_radius(target.pos, r):
			hit.append(b)
	for other in hit:
		_damage(other, shot["damage"])
		events.append({"type": "splash", "shot": shot, "target": other, "lethal": other.hp == 0})


func _end_of_tick() -> void:
	var now := tick_number() + 1
	_impacts(now)
	if match_state.result != "":
		return
	for b in buildings:
		if b.hp <= 0:
			continue
		var age: int = now - b.born
		# Разность целых накопленных потерь исключает дрейф и учитывает урон в бою.
		var lost := floorf((b.max_hp * age) / b.lifetime) - floorf((b.max_hp * (age - 1)) / b.lifetime)
		b.hp = maxf(0.0, b.hp - lost)
		if b.hp == 0:
			grid.occupy(b.area, false)
	var due := spells
	spells = due.filter(func(s): return s["detonate_at"] > now)
	for spell in due:
		if spell["detonate_at"] != now:
			continue
		var effect: Dictionary = spell["effect"]
		var pos: SimPos = spell["pos"]
		var side: String = spell["side"]
		var r: float = effect["radius"]
		for t in towers:
			if t.side == side or t.hp == 0 or not t.in_radius(pos, r):
				continue
			t.hp = maxf(0.0, t.hp - _js_round(effect["damage"] * effect["towerMultiplier"]))
			_hit_structure(t)
			if match_state.result != "":
				return
		for u in units:
			if u.hp != 0 and u.side != side and u.in_radius(pos, r):
				u.hp = maxf(0.0, u.hp - effect["damage"])
				events.append({"type": "blast", "target": u, "center": pos, "pos": u.pos})
		for b in buildings:
			if b.side != side and b.hp != 0 and b.in_radius(pos, r):
				b.hp = maxf(0.0, b.hp - effect["damage"])
				_hit_structure(b)


## Math.round из JavaScript: половина округляется вверх.
static func _js_round(x: float) -> float:
	return floorf(x + 0.5)


func _hit_structure(target: Fighter) -> void:
	if target.kind == "building":
		if target.hp == 0:
			grid.occupy(target.area, false)
		return
	target.enabled = true
	if target.hp != 0:
		return
	grid.destroy(target.slot)
	match_state.destroyed(target)
	if target.slot["kind"] == "side":
		for k in towers:
			if k.side == target.side and k.slot["kind"] == "king":
				k.enabled = true
				break


# ---------- Ход бойца ----------

func _act(u: Fighter) -> void:
	u.previous = u.pos
	if tick_number() < u.deploy_until:
		return
	var air := u.movement == "air"
	var changed := u.revision != grid.revision
	u.revision = grid.revision
	if changed:
		u.pursuit = {}
		u.plan = _empty_plan()
	var enemy: Fighter = null
	if u.card["target"] == "any":
		enemy = nearest_enemy(u, _targets, u.aggro_radius)
	var structure_reach := reach(u, STRUCTURE_EDGE)
	var range_sq := structure_reach * structure_reach
	if enemy != null:
		var hit := reach(u, enemy.radius)
		if SimPos.dist2(u.pos, enemy.pos) <= hit * hit:
			_attack(u, enemy)
		else:
			_chase(u, enemy)
		return
	if not u.can_hit("ground"):
		return
	if u.plan["target"] == null or not u.pursuit.is_empty():
		u.pursuit = {}
		u.plan = grid.route(u.pos, u.side, air)
	var tower: Fighter = null
	for t in towers:
		if u.plan["target"] != null and is_same(t.slot, u.plan["target"]):
			tower = t
			break
	var target: Fighter = tower
	if buildings.size() > 0:
		var best := tower.structure_distance(u.pos) if tower != null else INF
		for b in buildings:
			if b.side == u.side or b.hp == 0:
				continue
			var d: float = b.structure_distance(u.pos)
			if d < best:
				target = b
				best = d
		if target != null and target.kind == "building" and u.plan["building_id"] != target.id:
			var points := []
			if air:
				points = [target.pos]
			else:
				for c in grid.approach(ArenaGrid.sim_to_cell(u.pos), target.area, u.side):
					points.append(ArenaGrid.cell_center(c))
			u.plan = {"target": tower.slot if tower != null else null, "building_id": target.id, "points": points, "next": 0}
		elif target == tower and u.plan["building_id"] != -1:
			u.plan = grid.route(u.pos, u.side, air)
	if target == null:
		return
	if target.structure_distance(u.pos) > range_sq:
		# Соседи могли оттолкнуть бойца от цели после конца пути: подходим снова.
		if u.plan["next"] >= u.plan["points"].size():
			var near: SimPos = target.cells[0]
			for c in target.cells:
				if SimPos.dist2(u.pos, c) < SimPos.dist2(u.pos, near):
					near = c
			u.plan["points"].append(near)
		_advance(u, true)
		return
	_attack(u, target)


static func _empty_plan() -> Dictionary:
	return {"target": null, "building_id": -1, "points": [], "next": 0}


## Погоня. Путь сохраняем, пока цель остаётся в той же клетке.
func _chase(u: Fighter, target: Fighter) -> void:
	var goal := ArenaGrid.sim_to_cell(target.pos)
	var prev := u.pursuit
	if prev.is_empty() or prev["id"] != target.id or prev["cell"] != goal:
		var start := ArenaGrid.sim_to_cell(u.pos)
		var cells: Array[Vector2i] = []
		if u.movement == "air":
			pass
		elif target.movement == "air":
			var hit := reach(u, target.radius)
			var limit := hit * hit
			var tpos := target.pos
			cells = grid.path_to(start, func(c: Vector2i) -> bool: return SimPos.dist2(ArenaGrid.cell_center(c), tpos) <= limit, u.side)
		else:
			cells = grid.path(start, goal, u.side)
		if cells.is_empty() and u.movement == "ground" and target.movement == "air":
			cells.append(start)
		var points := []
		for c in cells:
			points.append(ArenaGrid.cell_center(c))
		if u.movement == "air" or (target.movement == "ground" and (cells.size() > 0 or start == goal)):
			points.append(target.pos)
		u.plan = {"target": null, "building_id": -1, "points": points, "next": 0}
		u.pursuit = {"id": target.id, "cell": goal}
	var plan := u.plan
	if plan["points"].size() > 0 and (u.movement == "air" or target.movement == "ground"):
		plan["points"][-1] = target.pos
	_advance(u, true)


## Можно ли пройти по прямой от a до b: линия центра и обе «щеки» тела.
func _straight(a: SimPos, b: SimPos, r: float) -> bool:
	var dx := b.x - a.x
	var dy := b.y - a.y
	var length := sqrt(dx * dx + dy * dy)
	if length < 1e-6:
		return true
	var nx := (-dy / length) * r * 0.8
	var ny := (dx / length) * r * 0.8
	var steps := int(ceil(length / 0.25))
	for i in range(1, steps + 1):
		var t := float(i) / steps
		for s in [0.0, 1.0, -1.0]:
			var cell := ArenaGrid.sim_to_cell(SimPos.new(a.x + dx * t + nx * s, a.y + dy * t + ny * s))
			if cell.x < 0 or not ArenaGrid.is_cell_inside(cell) or not grid.is_walkable(cell):
				return false
	return true


## Сглаживание пути: если до одной из следующих точек можно дойти по прямой, идём сразу к ней.
func _smooth(u: Fighter) -> void:
	if u.movement == "air":
		return
	var plan := u.plan
	var points: Array = plan["points"]
	var last := mini(points.size() - 1, plan["next"] + 5)
	for i in range(last, plan["next"], -1):
		if _straight(u.pos, points[i], u.radius):
			plan["next"] = i
			return


func _advance(u: Fighter, smooth: bool) -> void:
	if smooth:
		_smooth(u)
	var remaining := u.speed / SimCore.TICK_RATE
	var points: Array = u.plan["points"]
	while remaining > 0 and u.plan["next"] < points.size():
		var goal: SimPos = points[u.plan["next"]]
		var dx := goal.x - u.pos.x
		var dy := goal.y - u.pos.y
		var distance := sqrt(dx * dx + dy * dy)
		if distance > remaining:
			u.pos = SimPos.new(u.pos.x + (dx * remaining) / distance, u.pos.y + (dy * remaining) / distance)
			return
		u.pos = goal
		remaining -= distance
		u.plan["next"] += 1
