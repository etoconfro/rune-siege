## Базовые правила симуляции. Перенос src/sim/core.ts.
## Симуляция не знает про сцену, окно и время ОС. Случайность — только SeededRandom.
## Все дробные числа — float (64 бита), как number в TypeScript. Vector2 тут нельзя:
## он 32-битный, и бой разошёлся бы с браузерной версией.
class_name SimCore
extends RefCounted

const TICK_RATE := 20

static var _data := {}


static func seconds_to_ticks(seconds: float) -> int:
	return int(round(seconds * TICK_RATE))


## Данные из src/data (копия в godot/data, см. tools/sync-godot-data.sh).
static func data(name: String) -> Variant:
	if not _data.has(name):
		var text := FileAccess.get_file_as_string("res://data/%s.json" % name)
		var parsed = JSON.parse_string(text)
		assert(parsed != null, "Не читается data/%s.json" % name)
		_data[name] = parsed
	return _data[name]
