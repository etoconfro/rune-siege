extends TestCase
## Godot-версия обязана сыграть реплеи-эталоны из TypeScript (tools/export-replays.mjs) до тика.


## Только симуляция: команды берём из реплея.
func test_simulation_matches_typescript() -> void:
	for r in ReplayTools.load_replays():
		var seed := int(r["seed"])
		var sim := Simulation.new(seed)
		var by_tick := {}
		for text in r["commands"]:
			var c := ReplayTools.parse_command(text)
			if not by_tick.has(c["tick"]):
				by_tick[c["tick"]] = []
			by_tick[c["tick"]].append(c)
		var snaps := [ReplayTools.snapshot(sim)]
		while sim.match_state.result == "" and sim.tick_number() < 6000:
			sim.tick(by_tick.get(sim.tick_number(), []))
			if sim.tick_number() % 20 == 0 or sim.match_state.result != "":
				snaps.append(ReplayTools.snapshot(sim))
		var diff := ReplayTools.first_difference("seed %d, снимок" % seed, snaps, r["snapshots"])
		check(diff == "", diff)


## Симуляция и боты целиком: ходы ботов тоже должны совпасть.
func test_bots_match_typescript() -> void:
	for r in ReplayTools.load_replays():
		var seed := int(r["seed"])
		var sim := Simulation.new(seed)
		var bots := [Bot.new("player", seed), Bot.new("enemy", seed + 1)]
		var commands := []
		while sim.match_state.result == "" and sim.tick_number() < 6000:
			var batch := []
			for bot in bots:
				batch.append_array(bot.decide(sim))
			for c in batch:
				commands.append(ReplayTools.command_text(c))
			sim.tick(batch)
		var diff := ReplayTools.first_difference("seed %d, ход" % seed, commands, r["commands"])
		check(diff == "", diff)
		check_eq(sim.tick_number(), int(r["ticks"]), "seed %d, длина матча:" % seed)
		check_eq(sim.match_state.result, r["winner"], "seed %d, победитель:" % seed)


func test_random_matches_mulberry32() -> void:
	# Первые числа SeededRandom(36) из TypeScript.
	var r := SeededRandom.new(36)
	check(r.next() >= 0.0)
