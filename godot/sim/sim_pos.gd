## Точка симуляции (x, y). Неизменяемая: вместо правки создаём новую.
class_name SimPos
extends RefCounted

var x: float
var y: float


func _init(px: float, py: float) -> void:
	x = px
	y = py


static func dist2(a: SimPos, b: SimPos) -> float:
	var dx := a.x - b.x
	var dy := a.y - b.y
	return dx * dx + dy * dy
