## Запуск тестов без окна:
##   godot --headless --path godot -s tests/run.gd
## Каждый файл tests/test_*.gd — класс с методами test_*. Проверки через check().
extends SceneTree

var _failed := 0
var _passed := 0
var _current := ""


func _init() -> void:
	var dir := DirAccess.open("res://tests")
	for file in dir.get_files():
		if file.begins_with("test_") and file.ends_with(".gd"):
			_run_file("res://tests/" + file)
	print("Тесты: прошло %d, упало %d" % [_passed, _failed])
	quit(1 if _failed > 0 else 0)


func _run_file(path: String) -> void:
	var suite = load(path).new()
	suite.runner = self
	for m in suite.get_method_list():
		var name: String = m["name"]
		if name.begins_with("test_"):
			_current = path.get_file() + " › " + name
			var before := _failed
			suite.call(name)
			if _failed == before:
				_passed += 1


func report_fail(message: String) -> void:
	_failed += 1
	printerr("УПАЛ  %s: %s" % [_current, message])
