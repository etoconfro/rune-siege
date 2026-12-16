## Тело из Blender, объёмные крылья и попона из sculpt.gd.
class_name GriffinModel
extends Node3D

const Sculpt = preload("res://render/sculpt.gd")
const TEAM := {"player": Color("#2f63e8"), "enemy": Color("#e2402c")}
const ALTITUDE := 2.25

var _pose := Node3D.new()
var _wings: Array = []
var _phase := 0.0
var _ready := false
var _attack_time := -1.0
var _cruise := 0.0
var _death_time := -1.0


func setup(side: String) -> void:
	var root: Node3D = load("res://assets/models/units/griffin.glb").instantiate()
	var body: MeshInstance3D = root.find_child("griffin_body", true, false).duplicate()
	root.free()
	_phase = randf() * TAU
	_pose.scale = Vector3.ONE * 1.05
	add_child(_pose)
	_pose.add_child(body)
	for sign in [-1.0, 1.0]:
		var shoulder := Node3D.new()
		shoulder.position = Vector3(sign * 0.2, 0.36, 0.32)
		shoulder.scale.x = sign
		shoulder.add_child(Sculpt.new().part("wing"))
		var tip := Node3D.new()
		tip.position.x = 0.7
		tip.add_child(Sculpt.new().part("tip"))
		shoulder.add_child(tip)
		_pose.add_child(shoulder)
		_wings.append({"shoulder": shoulder, "tip": tip, "sign": sign})
	_pose.add_child(Sculpt.new().part("mantle",TEAM[side]))
	position.y = ALTITUDE


func animate(delta: float, moving: bool, attacked: bool) -> void:
	if attacked:
		_attack_time = 0.0
	if _attack_time >= 0:
		_attack_time += delta
	var attacking := _attack_time >= 0 and _attack_time < 0.45
	_cruise += (float(moving) - _cruise) * (1 - exp(-6 * delta))
	_phase += delta * TAU * (1.8 + 0.6 * _cruise)
	var wave := sin(_phase)
	var flap := wave - 0.12 * sin(2.0 * _phase)
	var a := sin((_attack_time / 0.45) * PI) if attacking else 0.0
	_pose.position = Vector3(0, -0.12 * flap - 0.18 * a, 0.5 * a)
	_pose.rotation.x = 0.04 + 0.1 * _cruise + 0.05 * flap + 0.5 * a
	for w in _wings:
		w["shoulder"].rotation.z = w["sign"] * ((0.15 + 0.62 * flap) * (1 - a) + 1.1 * a)
		w["tip"].rotation.z = 0.44 * sin(_phase - 0.95) * (1 - a) + 0.3 * a


func die() -> void:
	_death_time = 0.0


## Крылья складываются, грифон заваливается набок и падает на землю.
func update_death(delta: float) -> void:
	if _death_time < 0:
		return
	_death_time += delta
	var t := minf(1.0, _death_time / 0.52)
	for w in _wings:
		w["shoulder"].rotation.z = lerpf(w["shoulder"].rotation.z, w["sign"] * -0.35, 0.2)
		w["tip"].rotation.z = lerpf(w["tip"].rotation.z, -0.8, 0.2)
	_pose.rotation.z = 1.3 * t
	_pose.position.y = -(ALTITUDE - 0.45) * t * t
