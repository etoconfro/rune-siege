## Корона счёта: золотая, если взята, иначе тёмный силуэт. Рисуется векторно.
class_name CrownIcon
extends Control

var filled := false:
	set(v):
		filled = v
		queue_redraw()
var gold_top := Color("#fff3b0")
var gold_bottom := Color("#e9a521")


func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	resized.connect(queue_redraw)


static func points(s: Vector2) -> PackedVector2Array:
	var n := [Vector2(0.14, 0.9), Vector2(0.06, 0.3), Vector2(0.32, 0.52), Vector2(0.5, 0.14),
		Vector2(0.68, 0.52), Vector2(0.94, 0.3), Vector2(0.86, 0.9)]
	var pts := PackedVector2Array()
	for p in n:
		pts.append(p * s)
	return pts


func _draw() -> void:
	var pts := points(size)
	var top := gold_top if filled else Color(0.32, 0.3, 0.42, 0.85)
	var bottom := gold_bottom if filled else Color(0.18, 0.16, 0.26, 0.85)
	var cols := PackedColorArray()
	for p in pts:
		cols.append(top.lerp(bottom, p.y / size.y))
	draw_polygon(pts, cols)
	var line := pts.duplicate()
	line.append(pts[0])
	var edge := Color("#6b3d00") if filled else Color(0, 0, 0, 0.5)
	draw_polyline(line, edge, maxf(1.5, size.x * 0.06), true)
	for tip in [pts[1], pts[3], pts[5]]:
		draw_circle(tip, size.x * 0.085, top)
		draw_arc(tip, size.x * 0.085, 0, TAU, 16, edge, maxf(1.0, size.x * 0.04), true)
	if filled:
		draw_rect(Rect2(Vector2(0.2, 0.7) * size, Vector2(0.6, 0.08) * size), Color(1, 1, 1, 0.45))
