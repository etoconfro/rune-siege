## Рука, колода и мана одной стороны. Перенос PlayerCards из src/sim/cards.ts.
class_name PlayerCards
extends RefCounted

var mana: int
var hand: Array = []
var deck: Array = []
var _progress := 0
var _interval := Cards.mana_interval()
var _max := Cards.max_mana()


func _init(random: SeededRandom, match_deck: Array) -> void:
	var rules: Dictionary = SimCore.data("deck")
	mana = int(rules["startingMana"])
	deck = match_deck.duplicate()
	for i in range(deck.size() - 1, 0, -1):
		var j := random.int_below(i + 1)
		var tmp = deck[i]
		deck[i] = deck[j]
		deck[j] = tmp
	var size := int(rules["handSize"])
	hand = deck.slice(0, size)
	deck = deck.slice(size)


## Доля пути до следующей единицы маны (0–1). Только для показа полоски.
func mana_progress() -> float:
	return 0.0 if mana >= _max else minf(1.0, float(_progress) / _interval)


func regenerate(double_mana: bool) -> void:
	_progress += 2 if double_mana else 1
	if _progress >= _interval:
		_progress -= _interval
		if mana < _max:
			mana += 1


## Сыграть карту из руки. Пустой словарь — не хватило маны или нет такой карты.
func play(index: int) -> Dictionary:
	if index < 0 or index >= hand.size():
		return {}
	var card: Dictionary = hand[index]
	if mana < card["cost"]:
		return {}
	mana -= int(card["cost"])
	hand[index] = deck.pop_front()
	deck.append(card)
	return card
