## Время матча, короны, овертайм и итог. Перенос src/sim/match.ts.
class_name MatchState
extends RefCounted

var tick := 0
var overtime := false
## "" — бой идёт; иначе "player", "enemy" или "draw".
var result := ""
var crowns := {"player": 0, "enemy": 0}

var _regulation: int
var _overtime_end: int
var _double_at: int
var _king_crowns: int


func _init() -> void:
	var rules: Dictionary = SimCore.data("match")
	_regulation = SimCore.seconds_to_ticks(rules["durationSeconds"])
	_overtime_end = _regulation + SimCore.seconds_to_ticks(rules["overtimeSeconds"])
	_double_at = _regulation - SimCore.seconds_to_ticks(rules["doubleManaSeconds"])
	_king_crowns = int(rules["kingCrowns"])


func double_mana() -> bool:
	return tick >= _double_at


func seconds_left() -> int:
	return int(ceil(float((_overtime_end if overtime else _regulation) - tick) / SimCore.TICK_RATE))


func destroyed(tower) -> void:
	var attacker := "player" if tower.side == "enemy" else "enemy"
	if tower.slot["kind"] == "king":
		crowns[attacker] = _king_crowns
		result = attacker
	else:
		crowns[attacker] += 1
		if overtime:
			result = attacker


func finish_tick(towers: Array) -> void:
	tick += 1
	if result != "":
		return
	if tick == _regulation:
		if crowns["player"] == crowns["enemy"]:
			overtime = true
		else:
			result = "player" if crowns["player"] > crowns["enemy"] else "enemy"
	elif tick == _overtime_end:
		# Павшие башни уже учтены в коронах. Сравниваем потерянные HP уцелевших.
		var loss := {"player": 0.0, "enemy": 0.0}
		for t in towers:
			if t.hp > 0:
				loss[t.side] = maxf(loss[t.side], t.max_hp - t.hp)
		if loss["player"] == loss["enemy"]:
			result = "draw"
		else:
			result = "player" if loss["player"] < loss["enemy"] else "enemy"
