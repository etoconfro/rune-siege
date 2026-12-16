## Детерминированный генератор (mulberry32), бит в бит как SeededRandom в src/sim/core.ts.
class_name SeededRandom
extends RefCounted

const MASK := 0xFFFFFFFF

var state: int


func _init(seed: int) -> void:
	state = seed & MASK


## Нижние 32 бита произведения, как Math.imul. Делим на половины, чтобы не выйти за 64 бита.
static func imul(a: int, b: int) -> int:
	var a_hi := (a >> 16) & 0xFFFF
	var a_lo := a & 0xFFFF
	var b_hi := (b >> 16) & 0xFFFF
	var b_lo := b & 0xFFFF
	return (a_lo * b_lo + (((a_hi * b_lo + a_lo * b_hi) & 0xFFFF) << 16)) & MASK


## Число в [0, 1).
func next() -> float:
	state = (state + 0x6D2B79F5) & MASK
	var t := state
	t = imul(t ^ (t >> 15), t | 1)
	t = (t ^ ((t + imul(t ^ (t >> 7), t | 61)) & MASK)) & MASK
	return float((t ^ (t >> 14)) & MASK) / 4294967296.0


## Целое в [0, max_exclusive).
func int_below(max_exclusive: int) -> int:
	return int(floor(next() * max_exclusive))
