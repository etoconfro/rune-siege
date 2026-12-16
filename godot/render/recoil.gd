## Отлёт от взрыва — только на экране, бой (симуляция) его не знает.
## Перенос Recoil из src/render/motion.ts: боец взлетает по дуге с оборотом,
## падает с отскоком, лежит и через секунду плавно возвращается на своё место.
class_name Recoil
extends RefCounted

var x := 0.0
var z := 0.0
var lift := 0.0
var tilt := 0.0
var _start := -INF
var _dx := 0.0
var _dz := 0.0
var _high := false
var _origin_x := 0.0
var _origin_z := 0.0
var _origin_y := 0.0
var _landed := false


static func _smooth(t: float) -> float:
	var u := clampf(t, 0.0, 1.0)
	return u * u * (3.0 - 2.0 * u)


## Короткий толчок без взлёта (для тяжёлых): туда и обратно.
static func _knockback(t: float) -> float:
	if t <= 0.0 or t >= 1.0:
		return 0.0
	return sin(t / 0.18 * PI / 2.0) if t < 0.18 else pow(1.0 - (t - 0.18) / 0.82, 2.0)


## Дуга при постоянной тяжести, затем один короткий отскок.
static func _bounce(t: float, flight: float, height: float) -> float:
	if t < 0.0:
		return 0.0
	if t > flight:
		t -= flight
		flight *= 0.32
		height *= 0.32 * 0.32
	var u := minf(1.0, t / flight)
	return 4.0 * height * u * (1.0 - u)


## dx, dz — направление от центра взрыва к бойцу (в мире).
func blast(now: float, dx: float, dz: float, card_id: String) -> void:
	var distance := 1.1
	match card_id:
		"rat-pack": distance = 1.5
		"crossbowman": distance = 1.4
		"stone-golem": distance = 0.14
	var length := sqrt(dx * dx + dz * dz)
	_dx = dx * distance / length if length > 0.0 else distance
	_dz = dz * distance / length if length > 0.0 else 0.0
	_high = card_id != "stone-golem"
	_start = now
	_landed = false
	_origin_x = x
	_origin_z = z
	_origin_y = lift


## Возвращает true в момент приземления (для пыли).
func update(now: float) -> bool:
	var t := now - _start
	if is_inf(t) or t > 2.0:
		x = 0.0
		z = 0.0
		lift = 0.0
		tilt = 0.0
		return false
	var flight := 0.7 if _high else 0.52
	var rise := 1.0 - _smooth((t - 0.9) / 0.45)
	var travel: float
	if _high:
		travel = (1.0 - pow(1.0 - minf(1.0, t / (flight + 0.12)), 2.0)) * rise
	else:
		travel = _knockback(t / 0.28)
	var carry := 1.0 - _smooth(t / 0.18)
	x = _origin_x * carry + _dx * travel
	z = _origin_z * carry + _dz * travel
	lift = _origin_y * carry + (_bounce(t, flight, 1.8) if _high else 0.0)
	# Полный оборот в полёте, затем лёжа на боку, пока не вернётся на место.
	tilt = TAU * _smooth(t / flight) if _high and t < flight else 0.0
	if _high:
		tilt += 1.4 * _smooth(t / flight) * rise
	if not _high or _landed or t < flight:
		return false
	_landed = true
	return true
