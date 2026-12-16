## Бот. Перенос src/ai/bot.ts. Видит только открытое: поле, свою руку и ману.
class_name Bot
extends RefCounted

var side: String
var _random: SeededRandom
var _rules: Dictionary
var _min_delay: int
var _max_delay: int
## {intent, at} или пустой словарь.
var _pending := {}
## Линия поддержки голема или "".
var _support_lane := ""


func _init(p_side: String, seed: int) -> void:
	side = p_side
	_random = SeededRandom.new(seed)
	_rules = SimCore.data("bot")
	_min_delay = SimCore.seconds_to_ticks(_rules["minReactionSeconds"])
	_max_delay = SimCore.seconds_to_ticks(_rules["maxReactionSeconds"])


func _is_attacker(card: Dictionary) -> bool:
	return card["type"] == "unit" and card["target"] == "any"


## Ходы бота на этом тике: массив команд {tick, side, hand_index, pos}.
func decide(sim: Simulation) -> Array:
	if sim.match_state.result != "":
		return []
	var grid := sim.grid
	var me: PlayerCards = sim.players[side]
	var hand: Array = me.hand
	var mana := me.mana
	var tick := sim.tick_number()
	var units: Array = sim.units

	var rune := -1
	for i in hand.size():
		if hand[i]["type"] == "spell" and hand[i]["cost"] <= mana:
			rune = i
			break
	var spell: Dictionary = hand[rune] if rune >= 0 else {}
	var enemies := units.filter(func(u): return u.side != side)
	var cluster: Fighter = null
	if not spell.is_empty():
		var r: float = spell["spell"]["radius"]
		var r2 := r * r
		for u in enemies:
			if u.card["id"] == "rat-pack":
				cluster = u
				break
			var near := 0
			for other in enemies:
				if SimPos.dist2(u.pos, other.pos) <= r2:
					near += 1
			if near >= _rules["clusterSize"]:
				cluster = u
				break
	var threat: Fighter = null
	for u in units:
		if u.side == side or not grid.is_own_half(ArenaGrid.sim_to_cell(u.pos), side):
			continue
		var covered := false
		for b in sim.buildings:
			if b.side == side and SimPos.dist2(u.pos, b.pos) <= b.attack_radius * b.attack_radius:
				covered = true
				break
		if covered:
			continue
		# Не тратим всю ману на угрозу, уже находящуюся под огнём.
		for d in units:
			if d.side == side and d.card["target"] == "any" and d.can_hit(u.movement) and SimPos.dist2(d.pos, u.pos) <= d.attack_radius * d.attack_radius:
				covered = true
				break
		if covered:
			continue
		threat = u
		break

	var pick := func(ids: Array) -> int:
		for id in ids:
			for i in hand.size():
				if hand[i]["id"] == id and hand[i]["cost"] <= mana:
					return i
		return -1
	# Проверяем цель, руку и доступность карты заново на тике ответа.
	if _support_lane != "" and not hand.any(_is_attacker):
		_support_lane = ""
	var index := -1
	var threat_id: String = threat.card["id"] if threat != null else ""
	if cluster != null:
		index = rune
	elif threat_id == "stone-golem":
		index = pick.call(["rune-obelisk", "griffin", "crossbowman", "rat-pack", "rune-guard"])
	elif threat != null and threat.movement == "air":
		index = pick.call(["rune-obelisk", "crossbowman", "fire-mage", "griffin"])
	elif threat_id == "rat-pack":
		index = pick.call(["fire-mage", "rune-guard", "crossbowman", "rat-pack"])
	elif threat_id == "crossbowman":
		# Голем принимает выстрелы арбалетчика на себя и идёт в контратаку.
		index = pick.call(["stone-golem", "rune-guard", "rat-pack", "crossbowman"])
	elif threat != null:
		index = pick.call(["rune-obelisk", "crossbowman", "fire-mage", "rat-pack", "rune-guard", "griffin"])
	elif _support_lane != "":
		for i in hand.size():
			if _is_attacker(hand[i]) and hand[i]["cost"] <= mana:
				index = i
				break
	elif mana >= _rules["attackMana"]:
		index = pick.call(["griffin", "stone-golem", "rune-guard", "crossbowman", "rat-pack"])
	if index < 0:
		_pending = {}
		return []
	var intent := "attack"
	if cluster != null:
		intent = "spell"
	elif threat != null:
		# Свора — одна угроза: не сбрасываем задержку, когда «первой» становится другая крыса.
		intent = "defend-" + threat_id
	elif _support_lane != "":
		intent = "support"
	if _pending.is_empty() or _pending["intent"] != intent:
		_pending = {"intent": intent, "at": tick + _min_delay + _random.int_below(_max_delay - _min_delay + 1)}
	if tick < _pending["at"]:
		return []
	_pending = {}
	if cluster != null and not spell.is_empty():
		var delay := SimCore.seconds_to_ticks(spell["spell"]["delaySeconds"])
		var aim := SimPos.new(
			cluster.pos.x + (cluster.pos.x - cluster.previous.x) * delay,
			cluster.pos.y + (cluster.pos.y - cluster.previous.y) * delay
		)
		return [_command(tick, index, aim if grid.can_cast_spell(aim) else cluster.pos)]
	var back := 1 if side == "enemy" else -1
	if threat == null and _support_lane != "":
		# Выбираем поддержку только в момент хода, не расходуя случайные числа на каждом тике.
		var options := []
		for i in hand.size():
			if _is_attacker(hand[i]) and hand[i]["cost"] <= mana:
				options.append(i)
		index = options[_random.int_below(options.size())]
	var card: Dictionary = hand[index]
	var desired: Vector2i
	if threat != null:
		var cell := ArenaGrid.sim_to_cell(threat.pos)
		var gap := 0
		if card["type"] == "building":
			gap = int(_rules["obeliskGap"])
		elif card["id"] == "crossbowman" or card["id"] == "fire-mage":
			gap = int(_rules["supportGap"])
		# Нижний левый угол здания у игрока на один ряд дальше от реки, чем ближняя грань.
		var offset := int(card["building"]["size"]) - 1 if side == "player" and card["type"] == "building" else 0
		desired = Vector2i(cell.x, cell.y + back * gap - offset)
	else:
		var weakest: Fighter = null
		for t in sim.towers:
			if t.side != side and t.slot["kind"] == "side" and (weakest == null or t.hp < weakest.hp):
				weakest = t
		var lane := _support_lane
		if lane == "":
			lane = weakest.slot["lane"] if weakest != null else "left"
		var col := -1
		for c in ArenaGrid.BRIDGE_COLS:
			if ArenaGrid.lane_of_col(c) == lane:
				col = c
				break
		var bank := ArenaGrid.RIVER_END + 1 if side == "enemy" else ArenaGrid.RIVER_START - 1
		var depth := 0
		if card["id"] == "stone-golem":
			depth = int(_rules["golemBackRows"])
			_support_lane = lane
		elif _support_lane != "":
			for u in units:
				if u.side == side and u.card["id"] == "stone-golem" and ArenaGrid.lane_of_col(ArenaGrid.sim_to_cell(u.pos).x) == lane:
					depth = maxi(0, (ArenaGrid.sim_to_cell(u.pos).y - bank) * back + int(_rules["supportGap"]))
					break
			_support_lane = ""
		desired = Vector2i(col, bank + back * depth)
	var allowed := func(c: Vector2i) -> bool:
		if card["type"] == "building":
			return grid.can_place_building(c, int(card["building"]["size"]), side)
		return grid.can_place_unit(c, side)
	var chosen := Vector2i(-1, -1)
	if allowed.call(desired):
		chosen = desired
	else:
		var best_d := INF
		for c in grid.placement_cells(side):
			if not allowed.call(c):
				continue
			var d := float((c.x - desired.x) * (c.x - desired.x) + (c.y - desired.y) * (c.y - desired.y))
			if d < best_d:
				best_d = d
				chosen = c
	if chosen.x < 0:
		return []
	return [_command(tick, index, ArenaGrid.cell_center(chosen))]


func _command(tick: int, index: int, pos: SimPos) -> Dictionary:
	return {"tick": tick, "side": side, "hand_index": index, "pos": pos}
