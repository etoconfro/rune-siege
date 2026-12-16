## Карты, колода, рука и мана. Перенос src/sim/cards.ts.
## Карта — словарь из data/cards.json (числа в нём float, как в TypeScript).
class_name Cards
extends RefCounted


static func all() -> Array:
	return SimCore.data("cards")


static func by_id(id: String) -> Dictionary:
	for c in all():
		if c["id"] == id:
			return c
	assert(false, "Нет карты " + id)
	return {}


## Колода из 8 карт, одинаковая для обеих сторон, разный порядок после тасовки.
## repeat: "none" — карт уже восемь; "seeded" — случайный повтор; id — повтор этой карты.
static func match_deck(random: SeededRandom) -> Array:
	var rules: Dictionary = SimCore.data("deck")
	var ids: Array = rules["cards"].duplicate()
	if rules["repeat"] == "seeded":
		ids.append(ids[random.int_below(ids.size())])
	elif rules["repeat"] != "none":
		ids.append(rules["repeat"])
	var deck := []
	for id in ids:
		deck.append(by_id(id))
	return deck


static func mana_interval() -> int:
	return SimCore.seconds_to_ticks(SimCore.data("deck")["manaIntervalSeconds"])


static func max_mana() -> int:
	return int(SimCore.data("deck")["maxMana"])
