## Бой: ведёт симуляцию 20 тиков в секунду и показывает её (бойцы, здания, снаряды, руны).
## Игрок — синие (снизу), бот — красные. RS_WATCH=1 — бот против бота (для проверки).
## Ходы игрока приходят из ui/hud.gd через play_card().
extends Node3D

signal sound(name: String)
signal enemy_played(card_id: String)
signal tower_fallen(side: String, world: Vector3)
signal match_started

const SIDE_SHOT := {"player": Color("#4f8cff"), "enemy": Color("#ff5a3c")}
const GOLD := Color("#ffc93a")
## Огоньки души погибшего, как soul в браузере.
const SOUL := {"player": Color("#8cc4ff"), "enemy": Color("#ffa08c")}
const WIND := Color("#3fe0c8")
const FIRE := Color("#ff7a1a")

var sim: Simulation
var bots: Array
var arena: Node
var local := "player"
var watch := OS.get_environment("RS_WATCH") != ""
var _pending: Array = []

var _accum := 0.0
var _seed := 0
var _prev := {}
var _older := {}
var _actors := {}
var _dying: Array = []
var _faces := {}
var _shots := {}
var _spells := {}
var _buildings := {}


func _ready() -> void:
	arena = get_parent().get_node("Arena")
	Fx.pool(self)
	UnitActor.warm_up()
	restart()


func restart() -> void:
	for group in [_actors, _shots, _spells, _buildings]:
		for n in group.values():
			n.queue_free()
		group.clear()
	for a in _dying:
		a.queue_free()
	_dying.clear()
	_pending.clear()
	_prev.clear()
	_older.clear()
	_faces.clear()
	_accum = 0.0
	# Для проверки: RS_SEED=номер матча, RS_SKIP=сколько тиков промотать сразу.
	var first := _seed_first()
	if first and OS.get_environment("RS_SEED") != "":
		_seed = OS.get_environment("RS_SEED").to_int()
	else:
		_seed = randi() & 0x7FFFFFFF
	sim = Simulation.new(_seed)
	bots = [Bot.new("enemy", _seed)]
	if watch:
		bots = [Bot.new("player", _seed), Bot.new("enemy", _seed + 1)]
	arena.reset_towers()
	for i in OS.get_environment("RS_SKIP").to_int() if first else 0:
		var batch := []
		for bot in bots:
			batch.append_array(bot.decide(sim))
		sim.tick(batch)
	match_started.emit()


## Ход игрока: карта из руки в точку симуляции. Выполнится на ближайшем тике.
func play_card(hand_index: int, pos: SimPos) -> void:
	if sim.match_state.result != "":
		return
	_pending.append({"tick": sim.tick_number(), "side": local, "hand_index": hand_index, "pos": pos})
	sound.emit("place")


var _started := false


func _seed_first() -> bool:
	var first := not _started
	_started = true
	return first


func _physics_process(delta: float) -> void:
	if sim.match_state.result != "":
		return
	_accum += minf(delta, 0.25)
	var step := 1.0 / SimCore.TICK_RATE
	while _accum >= step and sim.match_state.result == "":
		_accum -= step
		_older = _prev
		_prev = {}
		for u in sim.units:
			_prev[u.id] = u.pos
		var batch := []
		for c in _pending:
			c["tick"] = sim.tick_number()
		batch.append_array(_pending)
		_pending.clear()
		for bot in bots:
			var cmds: Array = bot.decide(sim)
			if bot.side != local:
				for c in cmds:
					var hand: Array = sim.players[bot.side].hand
					if c["hand_index"] < hand.size() and sim.players[bot.side].mana >= hand[c["hand_index"]]["cost"]:
						enemy_played.emit(hand[c["hand_index"]]["id"])
			batch.append_array(cmds)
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
				if src.kind == "tower":
					arena.tower_shot(sim.towers.find(src))
					HitFx.muzzle(self, _source_point(src), SIDE_SHOT[src.side], 1.2)
				if e["type"] == "melee":
					_melee(src, tgt)
				if src.kind == "unit":
					sound.emit("attack-" + src.card["id"])
					if src.splash_radius > 0.0:
						Fx.mage_cast(self, _source_point(src))
					elif src.card["id"] == "crossbowman":
						HitFx.muzzle(self, _source_point(src), Color("#fff0c8"), 0.6)
				elif src.kind == "building":
					sound.emit("attack-rune-obelisk")
					HitFx.muzzle(self, _source_point(src), GOLD, 1.0)
			"impact":
				var shot: Dictionary = e["shot"]
				if shot["target"].kind == "tower":
					arena.tower_hit(sim.towers.find(shot["target"]))
				if shot["source"].splash_radius > 0.0:
					# Огненный шар мага взрывается на земле под целью, задевая соседей.
					var at := _target_point(shot["target"])
					Fx.mage_blast(self, Vector3(at.x, 0.05, at.z), shot["source"].splash_radius)
				else:
					_impact(shot)
				if shot["source"].splash_radius > 0.0:
					sound.emit("impact-fire-mage")
				elif shot["source"].kind != "tower":
					sound.emit("impact")
			"blast":
				var hit: UnitActor = _actors.get(e["target"].id)
				if hit:
					var from := ArenaGrid.sim_to_world(e["center"])
					var at := ArenaGrid.sim_to_world(e["pos"])
					hit.blast(at.x - from.x, at.z - from.z)
	var still := {}
	for s in sim.spells:
		still[s["id"]] = true
	for id in spells_before:
		if not still.has(id):
			var s: Dictionary = spells_before[id]
			Fx.explosion(self, ArenaGrid.sim_to_world(s["pos"]), float(s["effect"]["radius"]))
			arena.shake()
			sound.emit("explosion")


## Удар в ближнем бою: урон уже нанесён в этом тике, а картинка удара ждёт,
## пока оружие в анимации дойдёт до цели (HitFx.CONTACT).
func _melee(src: Fighter, tgt: Fighter) -> void:
	var id: String = src.card["id"]
	var wait: float = HitFx.CONTACT.get(id, 0.2)
	var victim: UnitActor = _actors.get(tgt.id)
	if victim:
		victim.hold_flash(wait)
	var from := ArenaGrid.sim_to_world(src.pos)
	var at := _target_point(tgt)
	var tower := sim.towers.find(tgt) if tgt.kind == "tower" else -1
	var color: Color = SOUL[src.side]
	if id == "rune-guard":
		var reach := clampf(Vector2(at.x - from.x, at.z - from.z).length() * 0.8, 1.0, 1.7)
		_later(wait - 0.1, HitFx.slash.bind(self, from, at, color, reach))
	_later(wait, func():
		if id == "stone-golem":
			var ahead := Vector3(at.x - from.x, 0, at.z - from.z)
			var ground := from + ahead.limit_length(src.radius + 0.9)
			HitFx.slam(self, ground, 1.4)
			arena.shake(0.35)
		elif id == "rat-pack":
			HitFx.bite(self, at, Color("#ff5a2e"))
		else:
			HitFx.impact(self, at, color, 1.0)
		if tower >= 0:
			arena.tower_hit(tower)
		sound.emit("impact"))


## Попадание снаряда: у каждого стрелка своё.
func _impact(shot: Dictionary) -> void:
	var src: Fighter = shot["source"]
	var at := _target_point(shot["target"])
	if src.kind == "unit" and src.card["id"] == "griffin":
		HitFx.gust_hit(self, at, WIND)
	elif src.kind == "unit" and src.card["id"] == "crossbowman":
		HitFx.impact(self, at, Color("#ffe2a8"), 0.75)
	else:
		HitFx.impact(self, at, _shot_color(shot), 1.15)


func _later(seconds: float, call: Callable) -> void:
	if seconds <= 0.0:
		call.call()
		return
	get_tree().create_timer(seconds, false).timeout.connect(func():
		if is_inside_tree():
			call.call())


func _process(delta: float) -> void:
	var subframe := Engine.get_physics_interpolation_fraction() / Engine.physics_ticks_per_second
	var alpha := clampf((_accum + subframe) * SimCore.TICK_RATE, 0.0, 1.0)
	if sim.match_state.result != "":
		alpha = 1.0
	var now := sim.tick_number()
	_sync_units(alpha, delta, now)
	_sync_buildings()
	_sync_shots(alpha, now)
	_sync_spells(alpha, now)
	arena.sync_towers(sim)


## Кубическая кривая Эрмита. Касательная на входе наследует прошлый шаг.
## При остановке или развороте не продолжаем движение в старом направлении.
static func interpolate_step(start: Vector3, previous: Vector3, step: Vector3, t: float) -> Vector3:
	var incoming := Vector3.ZERO
	if previous.dot(step) >= 0:
		incoming = previous.limit_length(step.length())
	return start + step*t + (incoming-step)*t*(1.0-t)*(1.0-t)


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
			if u.member == 0:
				sound.emit("spawn-" + u.card["id"])
		var from: SimPos = _prev.get(u.id, u.pos)
		var start := ArenaGrid.sim_to_world(from)
		var step := ArenaGrid.sim_to_world(u.pos) - start
		var previous := start - ArenaGrid.sim_to_world(_older.get(u.id, from))
		var world := interpolate_step(start, previous, step, alpha)
		var moving := step.length_squared() > 1e-6
		var face := world + step * 10.0
		if not moving and _faces.has(u.id):
			face = ArenaGrid.sim_to_world(_faces[u.id])
		var speed := step.length() * SimCore.TICK_RATE
		actor.target_glow = arena.placement.glow(u.id)
		actor.sync(u, world, moving, face, delta, now - 1, alpha, speed)
	for id in _actors.keys():
		if not alive.has(id):
			var a: UnitActor = _actors[id]
			_actors.erase(id)
			_faces.erase(id)
			a.die()
			Fx.soul(self, a.position, SOUL[a.side])
			_dying.append(a)
			sound.emit("death")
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
			Fx.summon(self, node.position, SIDE_SHOT[b.side], 1.4)
			sound.emit("spawn-rune-obelisk")
		arena.set_bar(node, b.hp / b.max_hp)
		Toon.flash(node, arena.placement.glow(b.id))
	for id in _buildings.keys():
		if not alive.has(id):
			var n: Node3D = _buildings[id]
			Fx.dust(self, n.position, 1.2)
			sound.emit("building")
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
	if src.card.get("id") == "fire-mage":
		return FIRE
	return Color("#fff0c8")


func _source_point(src: Fighter) -> Vector3:
	if src.kind == "tower":
		return ArenaGrid.sim_to_world(src.pos, 4.9 if src.slot["kind"] == "king" else 4.15)
	if src.kind == "building":
		# Выстрел из кристалла на лицевой стороне обелиска.
		return ArenaGrid.sim_to_world(src.pos, 2.05) + Vector3(0, 0, 0.6)
	if src.movement == "air":
		return ArenaGrid.sim_to_world(src.pos, GriffinModel.ALTITUDE + 0.3)
	if src.splash_radius > 0.0:
		# Огненный шар вылетает из камня на поднятом посохе мага.
		return ArenaGrid.sim_to_world(src.pos, 2.1)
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
		var gust: bool = src.kind == "unit" and src.card["id"] == "griffin"
		var fire: bool = src.splash_radius > 0.0
		if node == null:
			if bolt:
				node = HitFx.bolt(SIDE_SHOT[src.side])
			elif fire:
				node = Fx.mage_fireball()
			elif gust:
				node = HitFx.gust_blade(WIND)
			else:
				node = HitFx.charge(_shot_color(s), 0.27 if src.kind == "tower" else 0.25)
			node.set_meta("from", _source_point(src))
			add_child(node)
			_shots[s["id"]] = node
		var t := clampf((now - 1 + alpha - s["fired_at"] + 1) / float(maxi(1, s["impact_at"] - s["fired_at"])), 0.0, 1.0)
		var a: Vector3 = node.get_meta("from")
		var b := _target_point(s["target"])
		var p := a.lerp(b, t)
		if bolt:
			p.y += sin(t * PI) * minf(0.3, a.distance_to(b) * 0.045) * 4.0
		elif fire:
			var lift := minf(1.4, a.distance_to(b) * 0.22)
			p.y += sin(t * PI) * lift
			node.position = p
			Fx.aim_mage_fireball(node, (b - a) + Vector3.UP * lift * PI * cos(t * PI), Time.get_ticks_msec() / 1000.0)
			continue
		var dir := b - a
		node.position = p
		if gust:
			HitFx.aim_blade(node, dir)
			continue
		if not bolt:
			HitFx.spin_charge(node, Time.get_ticks_msec() / 1000.0)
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
			node.set_meta("start", s["detonate_at"] - SimCore.seconds_to_ticks(s["effect"]["delaySeconds"]))
			add_child(node)
			_spells[s["id"]] = node
			sound.emit("whistle")
		var total := float(s["detonate_at"] - int(node.get_meta("start")))
		var t := clampf((now - 1 + alpha - int(node.get_meta("start"))) / maxf(1.0, total), 0.0, 1.0)
		Fx.update_rune(node, t)
	for id in _spells.keys():
		if not live.has(id):
			_spells[id].queue_free()
			_spells.erase(id)
