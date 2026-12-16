## Временный показ боя для этапа G1: бот против бота простыми фигурами.
## Настоящие модели и эффекты — этап G2 (docs/GODOT_MIGRATION.md).
extends Node3D

const SIDE_COLOR := {"player": Color("#3d7bff"), "enemy": Color("#ff4a3d")}

var sim: Simulation
var bots: Array
var _accum := 0.0
var _nodes := {}
var _prev := {}
var _tower_nodes := {}
var _shots := {}
var _seed := 0
var _label: Label


func _ready() -> void:
	_label = get_node_or_null("../UI/Title")
	_restart()


func _restart() -> void:
	for n in _nodes.values():
		n.queue_free()
	for n in _shots.values():
		n.queue_free()
	_nodes.clear()
	_shots.clear()
	_seed += 1
	sim = Simulation.new(_seed)
	bots = [Bot.new("player", _seed), Bot.new("enemy", _seed + 1)]


func _physics_process(delta: float) -> void:
	_accum += delta
	var step := 1.0 / SimCore.TICK_RATE
	while _accum >= step:
		_accum -= step
		if sim.match_state.result != "":
			if sim.tick_number() > 0:
				_restart()
			continue
		_prev.clear()
		for u in sim.units:
			_prev[u.id] = u.pos
		var batch := []
		for bot in bots:
			batch.append_array(bot.decide(sim))
		sim.tick(batch)


func _process(_delta: float) -> void:
	var alpha := _accum * SimCore.TICK_RATE
	var alive := {}
	for u in sim.units:
		alive[u.id] = true
		var node: Node3D = _nodes.get(u.id)
		if node == null:
			node = _unit_mesh(u)
			_nodes[u.id] = node
			add_child(node)
		var from: SimPos = _prev.get(u.id, u.pos)
		var p := SimPos.new(lerpf(from.x, u.pos.x, alpha), lerpf(from.y, u.pos.y, alpha))
		node.position = ArenaGrid.sim_to_world(p, 1.6 if u.movement == "air" else 0.0)
		node.scale = Vector3.ONE * (0.5 if sim.tick_number() < u.deploy_until else 1.0)
	for id in _nodes.keys():
		if not alive.has(id):
			_nodes[id].queue_free()
			_nodes.erase(id)
	var flying := {}
	for s in sim.projectiles:
		flying[s["id"]] = true
		var ball: MeshInstance3D = _shots.get(s["id"])
		if ball == null:
			ball = MeshInstance3D.new()
			var m := SphereMesh.new()
			m.radius = 0.15
			m.height = 0.3
			ball.mesh = m
			ball.material_override = _mat(SIDE_COLOR[s["source"].side].lightened(0.5))
			_shots[s["id"]] = ball
			add_child(ball)
		var t := clampf((sim.tick_number() + alpha - s["fired_at"] + 1) / float(s["impact_at"] - s["fired_at"] + 1), 0, 1)
		var a := ArenaGrid.sim_to_world(s["from"], 1.5)
		var b := ArenaGrid.sim_to_world(s["target"].pos, 0.8)
		ball.position = a.lerp(b, t)
	for id in _shots.keys():
		if not flying.has(id):
			_shots[id].queue_free()
			_shots.erase(id)
	if _label:
		var c := sim.match_state.crowns
		_label.text = "Бот %d : %d бот  ·  %d с  ·  матч %d" % [c["player"], c["enemy"], sim.match_state.seconds_left(), _seed]
	get_parent().get_node("Arena").show_towers(sim)


func _unit_mesh(u: Fighter) -> Node3D:
	var node := MeshInstance3D.new()
	var m := CapsuleMesh.new()
	m.radius = u.radius * 0.8
	m.height = maxf(u.radius * 2.2, 1.0)
	node.mesh = m
	node.material_override = _mat(SIDE_COLOR[u.side])
	var holder := Node3D.new()
	node.position.y = m.height / 2
	holder.add_child(node)
	return holder


func _mat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	return m
