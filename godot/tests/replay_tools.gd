## Снимки и разбор реплеев. Формат тот же, что в tools/replays.ts.
class_name ReplayTools
extends RefCounted


static func bits(value: float) -> String:
	var b := PackedByteArray()
	b.resize(8)
	b.encode_double(0, value)
	return "%08x%08x" % [b.decode_u32(4), b.decode_u32(0)]


static func from_bits(hex: String) -> float:
	var b := PackedByteArray()
	b.resize(8)
	b.encode_u32(4, hex.substr(0, 8).hex_to_int())
	b.encode_u32(0, hex.substr(8, 8).hex_to_int())
	return b.decode_double(0)


static func pos_text(p: SimPos) -> String:
	return bits(p.x) + "," + bits(p.y)


static func command_text(c: Dictionary) -> String:
	return "%d|%s|%d|%s" % [c["tick"], c["side"], c["hand_index"], pos_text(c["pos"])]


static func parse_command(text: String) -> Dictionary:
	var parts := text.split("|")
	var xy := parts[3].split(",")
	return {
		"tick": parts[0].to_int(), "side": parts[1], "hand_index": parts[2].to_int(),
		"pos": SimPos.new(from_bits(xy[0]), from_bits(xy[1])),
	}


static func snapshot(sim: Simulation) -> String:
	var side := func(s: String) -> String:
		var p: PlayerCards = sim.players[s]
		var ids := PackedStringArray()
		for c in p.hand:
			ids.append(c["id"])
		return "%d:%s" % [p.mana, ",".join(ids)]
	var towers := PackedStringArray()
	for t in sim.towers:
		towers.append("%d%s" % [int(t.hp), "+" if t.enabled else "-"])
	var units := PackedStringArray()
	for u in sim.units:
		units.append("%d:%d:%s" % [u.id, int(u.hp), pos_text(u.pos)])
	var buildings := PackedStringArray()
	for b in sim.buildings:
		buildings.append("%d:%d" % [b.id, int(b.hp)])
	var spells := PackedStringArray()
	for s in sim.spells:
		spells.append("%d@%d" % [s["id"], s["detonate_at"]])
	var shots := PackedStringArray()
	for p in sim.projectiles:
		shots.append("%d>%d@%d" % [p["id"], p["target"].id, p["impact_at"]])
	var result := "null" if sim.match_state.result == "" else sim.match_state.result
	return "|".join([
		str(sim.tick_number()), side.call("player"), side.call("enemy"), ",".join(towers),
		";".join(units), ";".join(buildings), ";".join(spells), ";".join(shots), result,
	])


static func load_replays() -> Array:
	var list := []
	var dir := DirAccess.open("res://tests/replays")
	var files := Array(dir.get_files())
	files.sort()
	for f in files:
		if f.ends_with(".json"):
			list.append(JSON.parse_string(FileAccess.get_file_as_string("res://tests/replays/" + f)))
	return list


## Первое расхождение двух списков строк или "" если совпали.
static func first_difference(label: String, actual: Array, expected: Array) -> String:
	for i in mini(actual.size(), expected.size()):
		if actual[i] != expected[i]:
			return "%s №%d\n  ждали: %s\n  вышло: %s" % [label, i, expected[i], actual[i]]
	if actual.size() != expected.size():
		return "%s: ждали %d строк, вышло %d" % [label, expected.size(), actual.size()]
	return ""
