## Шаг по пройденному расстоянию, укус с выпадом и падение на бок.
extends Node3D

const Sculpt = preload("res://render/sculpt.gd")
var _body: MeshInstance3D
var _paws: Array[MeshInstance3D] = []
var _step := 0.0
var _bite := 1.0
var _clock := 0.0


func setup(team: Color, member: int) -> void:
	_step = member * 1.75
	_body = Sculpt.new().part("mouse", team)
	add_child(_body)
	for i in 2:
		var pair := Sculpt.new().part("feet")
		pair.scale.x = -1 if i else 1
		_paws.append(pair)
		add_child(pair)


func animate(delta: float, speed: float, attack: bool) -> void:
	_clock += delta
	_step += TAU * speed * delta / 0.82
	_bite = 0 if attack else minf(1, _bite + delta/0.39)
	var lunge := sin(PI * _bite)
	var stride := clampf(speed / 1.8, 0, 1)
	for i in 2:
		var phase := _step + PI*i
		_paws[i].position = Vector3(0, maxf(0,cos(phase))*0.115, sin(phase)*0.145)*stride + Vector3.BACK * (0.21*lunge)
	_body.position = Vector3(0, 0.017*sin(_clock*6)+0.079*absf(sin(_step))*stride, 0.24*lunge)
	_body.rotation.x = 0.15*lunge + 0.06*cos(_step*2.0)*stride


func fall(t: float) -> void:
	rotation.z = smoothstep(0,0.36,t)*1.45
	position.y = 0.32*smoothstep(0,0.36,t)
