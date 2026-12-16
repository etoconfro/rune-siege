## Основа для тестов: check(условие, сообщение), check_eq(факт, ожидание).
class_name TestCase
extends RefCounted

var runner


func check(cond: bool, message := "условие не выполнено") -> void:
	if not cond:
		runner.report_fail(message)


func check_eq(actual, expected, message := "") -> void:
	if actual != expected:
		runner.report_fail("%s ожидалось %s, получено %s" % [message, expected, actual])
