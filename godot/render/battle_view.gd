## Показ боя: бойцы, здания, снаряды, руны, разрушения. Только читает Simulation.
## Сейчас бой ведут два бота; рука игрока появится в G3.
extends Node3D

const SIDE_SHOT := {"player": Color("#4f8cff"), "enemy": Color("#ff5a3c")}
const GOLD := Color("#ffc93a")
const WIND := Color("#3fe0c8")

var sim: Simulation
var bots: Array
var arena: Node

var _accum := 0.0
var _seed := 0
var _prev := {}
var _actors := {}
var _dying: Array = []
var _faces := {}
var _shots := {}
var _spells := {}
var _buildings := {}
var _label: Label
var _end_pause := 0.0


func _ready() -> void:
	arena = get_parent().get_node("Arena")
	_label = get_node_or_null("../UI/Title")
	_restart()


func _restart() -> void:
	for group in [_actors, _shots, _spells, _buildings]:
		for n in group.values():
			n.queue_free()
		group.clear()
	for a in _dying:
		a.queue_free()
	_dying.clear()
	_seed += 1
	sim = Simulation.new(_seed)
	bots = [Bot.new("player", _seed), Bot.new("enemy", _seed + 1)]
	arena.reset_towers()
	# Для проверки: RS_SEED=номер матча, RS_SKIP=сколько тиков промотать сразу.
	if _seed == 1 and OS.get_environment("RS_SEED") != "":
		_seed = OS.get_environment("RS_SEED").to_int()
		sim = Simulation.new(_seed)
		bots = [Bot.new("player", _seed), Bot.new("enemy", _seed + 1)]
	for i in OS.get_environment("RS_SKIP").to_int() if _seed_first() else 0:
		var batch := []
		for bot in bots:
			batch.append_array(bot.decide(sim))
		sim.tick(batch)


var _started := false


func _seed_first() -> bool:
	var first := not _started
	_started = true
	return first


func _physics_process(delta: float) -> void:
	if sim.match_state.result != "":
		_end_pause += delta
		if _end_pause > 3.0:
			_end_pause = 0.0
			_restart()
		return
	_accum += delta
	var step := 1.0 / SimCore.TICK_RATE
	while _accum >= step and sim.match_state.result == "":
		_accum -= step
		_prev.clear()
		for u in sim.units:
			_prev[u.id] = u.pos
		var batch := []
		for bot in bots:
			batch.append_array(bot.decide(sim))
		var spells_before := {}
		for s in sim.spells:
			spells_before[s["id"]] = s
		sim.tick(batch)
		_on_events(spells_before)


func _on_events(spells_before: Dictionary) -> void:
	for e in sim.events:
		match e["type"]:
			"shot", "melee":
				var src: Fighter = e["shot"]["source"] if e["type"] == "shot" else e["source"]
				var tgt: Fighter = e["shot"]["target"] if e["type"] == "shot" else e["target"]
				_faces[src.id] = tgt.pos
			"impact":
				var shot: Dictionary = e["shot"]
				Fx.burst(self, _target_point(shot["target"]), _shot_color(shot), 10, 0.25)
			"blast":
				pass
	var still := {}
	for s in sim.spells:
		still[s["id"]] = true
	for id in spells_before:
		if not still.has(id):
			var s: Dictionary = spells_before[id]
			Fx.explosion(self, ArenaGrid.sim_to_world(s["pos"]), float(s["effect"]["radius"]))


func _process(delta: float) -> void:
	var alpha := clampf(_accum * SimCore.TICK_RATE, 0.0, 1.0)
	var now := sim.tick_number()
	_sync_units(alpha, delta, now)
	_sync_buildings()
	_sync_shots(alpha, now)
	_sync_spells(alpha, now)
	arena.sync_towers(sim)
	if _label:
		var c := sim.match_state.crowns
		var r := sim.match_state.result
		var tail := "" if r == "" else ("  ·  ничья" if r == "draw" else ("  ·  победа синих" if r == "player" else "  ·  победа красных"))
		var t := sim.match_state.seconds_left()
		_label.text = "Синие %d : %d красные  ·  %d:%02d%s" % [c["player"], c["enemy"], t / 60, t % 60, tail]


func _sync_units(alpha: float, delta: float, now: int) -> void:
	var alive := {}
	for u in sim.units:
		alive[u.id] = true
		var actor: UnitActor = _actors.get(u.id)
		if actor == null:
			actor = UnitActor.new()
			add_child(actor)
			actor.setup(u)
			_actors[u.id] = actor
			Fx.burst(self, ArenaGrid.sim_to_world(u.pos, 0.2), SIDE_SHOT[u.side].lightened(0.4), 12, 0.5)
		var from: SimPos = _prev.get(u.id, u.pos)
		var p := SimPos.new(lerpf(from.x, u.pos.x, alpha), lerpf(from.y, u.pos.y, alpha))
		var world := ArenaGrid.sim_to_world(p)
		var moving := SimPos.dist2(from, u.pos) > 1e-6
		var face: Vector3 = world + Vector3(u.pos.x - from.x, 0, -(u.pos.y - from.y)) * 10.0
		if not moving and _faces.has(u.id):
			face = ArenaGrid.sim_to_world(_faces[u.id])
		actor.sync(u, world, moving, face, delta, now)
	for id in _actors.keys():
		if not alive.has(id):
			var a: UnitActor = _actors[id]
			_actors.erase(id)
			_faces.erase(id)
			a.die()
			_dying.append(a)
	for a in _dying.duplicate():
		if a.update_death(delta):
			_dying.erase(a)
			a.queue_free()


func _sync_buildings() -> void:
	var alive := {}
	for b in sim.buildings:
		alive[b.id] = true
		var node: Node3D = _buildings.get(b.id)
		if node == null:
			node = arena.make_obelisk(b)
			add_child(node)
			_buildings[b.id] = node
			Fx.burst(self, node.position + Vector3(0, 0.3, 0), SIDE_SHOT[b.side].lightened(0.4), 16, 0.8)
		arena.set_bar(node, b.hp / b.max_hp)
	for id in _buildings.keys():
		if not alive.has(id):
			var n: Node3D = _buildings[id]
			Fx.dust(self, n.position, 1.2)
			n.queue_free()
			_buildings.erase(id)


func _shot_color(shot: Dictionary) -> Color:
	var src: Fighter = shot["source"]
	if src.kind == "tower":
		return SIDE_SHOT[src.side]
	if src.kind == "building":
		return GOLD
	if src.card.get("id") == "griffin":
		return WIND
	return Color("#fff0c8")


func _source_point(src: Fighter) -> Vector3:
	if src.kind == "tower":
		return ArenaGrid.sim_to_world(src.pos, 4.9 if src.slot["kind"] == "king" else 4.15)
	if src.kind == "building":
		return ArenaGrid.sim_to_world(src.pos, 2.6)
	if src.movement == "air":
		return ArenaGrid.sim_to_world(src.pos, GriffinModel.ALTITUDE + 0.3)
	return ArenaGrid.sim_to_world(src.pos, 1.3)


func _target_point(t: Fighter) -> Vector3:
	if t.kind == "tower":
		return ArenaGrid.sim_to_world(t.pos, 2.4)
	if t.kind == "building":
		return ArenaGrid.sim_to_world(t.pos, 1.2)
	if t.movement == "air":
		return ArenaGrid.sim_to_world(t.pos, GriffinModel.ALTITUDE + 0.2)
	return ArenaGrid.sim_to_world(t.pos, 0.9 if t.card["id"] != "rat-pack" else 0.4)


func _sync_shots(alpha: float, now: int) -> void:
	var live := {}
	for s in sim.projectiles:
		live[s["id"]] = true
		var node: Node3D = _shots.get(s["id"])
		var src: Fighter = s["source"]
		var bolt: bool = src.kind == "unit" and src.card["id"] == "crossbowman"
		if node == null:
			node = Fx.bolt() if bolt else Fx.orb(_shot_color(s), 0.22 if src.kind == "tower" else 0.26)
			node.set_meta("from", _source_point(src))
			add_child(node)
			_shots[s["id"]] = node
		var t := clampf((now - 1 + alpha - s["fired_at"] + 1) / float(maxi(1, s["impact_at"] - s["fired_at"])), 0.0, 1.0)
		var a: Vector3 = node.get_meta("from")
		var b := _target_point(s["target"])
		var p := a.lerp(b, t)
		if bolt:
			p.y += sin(t * PI) * minf(0.3, a.distance_to(b) * 0.045) * 4.0
		var dir := b - a
		node.position = p
		if dir.length() > 0.01:
			node.look_at(p + dir, Vector3.UP)
	for id in _shots.keys():
		if not live.has(id):
			_shots[id].queue_free()
			_shots.erase(id)


func _sync_spells(alpha: float, now: int) -> void:
	var live := {}
	for s in sim.spells:
		live[s["id"]] = true
		var node: Node3D = _spells.get(s["id"])
		if node == null:
			node = Fx.rune_target(float(s["effect"]["radius"]), SIDE_SHOT[s["side"]])
			node.position = ArenaGrid.sim_to_world(s["pos"])
			node.set_meta("start", now)
			add_child(node)
			_spells[s["id"]] = node
		var total := float(s["detonate_at"] - int(node.get_meta("start")))
		var t := clampf((now + alpha - int(node.get_meta("start"))) / maxf(1.0, total), 0.0, 1.0)
		Fx.update_rune(node, t)
	for id in _spells.keys():
		if not live.has(id):
			_spells[id].queue_free()
			_spells.erase(id)
