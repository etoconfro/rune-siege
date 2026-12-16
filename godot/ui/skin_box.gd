## Объёмная плашка интерфейса в мультяшном стиле: мягкая тень, тёмная «губа» снизу,
## тело с градиентом сверху вниз, блик на верхней половине и обводка.
## Рисуется один раз при изменении размера или цвета (для полосы маны — каждый кадр).
class_name SkinBox
extends Control

@export var top := Color("#5a4a78"):
	set(v):
		top = v
		queue_redraw()
@export var bottom := Color("#2c2140"):
	set(v):
		bottom = v
		queue_redraw()
@export var border_color := Color(0, 0, 0, 0.55):
	set(v):
		border_color = v
		queue_redraw()
@export var border := 2.5
@export var radius := 14.0
## Высота тёмной кромки снизу (кнопка «стоит» на ней). 0 — плоская плашка.
@export var rim := 0.0
@export var rim_color := Color(0, 0, 0, 0.45)
## Сила блика сверху (0 — без блика).
@export var gloss := 0.22
## Прозрачность мягкой тени под плашкой (0 — без тени).
@export var shadow := 0.0
## Круг вместо скруглённого прямоугольника (камень маны, цена карты).
@export var circle := false


func _init(t := Color("#5a4a78"), b := Color("#2c2140"), r := 14.0) -> void:
	top = t
	bottom = b
	radius = r
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	resized.connect(queue_redraw)


static func rounded(rect: Rect2, r: float, steps := 6) -> PackedVector2Array:
	var pts := PackedVector2Array()
	r = minf(r, minf(rect.size.x, rect.size.y) * 0.5)
	var corners := [
		[rect.position + Vector2(rect.size.x - r, r), -PI / 2],
		[rect.position + Vector2(rect.size.x - r, rect.size.y - r), 0.0],
		[rect.position + Vector2(r, rect.size.y - r), PI / 2],
		[rect.position + Vector2(r, r), PI],
	]
	for c in corners:
		for i in steps + 1:
			var a: float = c[1] + PI / 2 * i / steps
			pts.append(c[0] + Vector2(cos(a), sin(a)) * r)
	return pts


func _shape(rect: Rect2, r: float) -> PackedVector2Array:
	if circle:
		var pts := PackedVector2Array()
		var c := rect.get_center()
		var rx := rect.size.x * 0.5
		var ry := rect.size.y * 0.5
		for i in 40:
			var a := TAU * i / 40.0
			pts.append(c + Vector2(cos(a) * rx, sin(a) * ry))
		return pts
	return rounded(rect, r)


func _gradient(pts: PackedVector2Array, y0: float, y1: float, c0: Color, c1: Color) -> PackedColorArray:
	var cols := PackedColorArray()
	for p in pts:
		cols.append(c0.lerp(c1, clampf((p.y - y0) / maxf(1.0, y1 - y0), 0.0, 1.0)))
	return cols


func _draw() -> void:
	if size.x < 2 or size.y < 2:
		return
	var body := Rect2(Vector2.ZERO, size - Vector2(0, rim))
	if shadow > 0.0:
		for i in 3:
			var grow := 2.0 + i * 3.0
			var sr := Rect2(body.position + Vector2(-grow * 0.5, rim + 3 + i), body.size + Vector2(grow, grow * 0.5))
			draw_colored_polygon(_shape(sr, radius + grow * 0.5), Color(0, 0, 0, shadow / 3.0))
	if rim > 0.0:
		draw_colored_polygon(_shape(Rect2(Vector2(0, rim), body.size), radius), rim_color)
	var pts := _shape(body, radius)
	draw_polygon(pts, _gradient(pts, 0, body.size.y, top, bottom))
	if gloss > 0.0:
		var inset := border + 2.0
		var g := Rect2(Vector2(inset, inset), Vector2(body.size.x - inset * 2, body.size.y * 0.48 - inset))
		if g.size.x > 2 and g.size.y > 2:
			var gp := _shape(g, maxf(2.0, radius - inset))
			draw_polygon(gp, _gradient(gp, g.position.y, g.end.y, Color(1, 1, 1, gloss), Color(1, 1, 1, gloss * 0.15)))
	if border > 0.0 and border_color.a > 0.0:
		var outline := pts.duplicate()
		outline.append(pts[0])
		draw_polyline(outline, border_color, border, true)
