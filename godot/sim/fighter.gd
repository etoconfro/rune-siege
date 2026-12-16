## Боец, башня или здание. В TypeScript это Unit, Tower и Building (src/sim/*.ts);
## здесь один класс, вид в поле kind: "unit", "tower" или "building".
class_name Fighter
extends RefCounted

var kind: String
var id: int
var side: String
var max_hp: float
var hp: float
var attacks: String
var damage: float
var has_projectile := false
var projectile_speed := 0.0
## Снаряд задевает врагов в этом радиусе вокруг цели (огненный маг); 0 — нет.
var splash_radius := 0.0
var attack_radius: float
var cooldown_ticks: int
var ready_at := 0
var pos: SimPos

# Башня и здание: центры клеток.
var cells: Array = []
# Башня.
var slot: Dictionary = {}
var enabled := false
# Здание.
var area: Rect2i
var born := 0
var lifetime := 0
# Боец.
var card: Dictionary = {}
var movement := ""
var member := 0
var speed := 0.0
var aggro_radius := 0.0
var radius := 0.0
var previous: SimPos
var deploy_until := 0
var deploy_ticks := 0
var plan: Dictionary = {}
var revision := 0
## Погоня: {id, cell} или пустой словарь.
var pursuit: Dictionary = {}


func _set_stats(stats: Dictionary) -> void:
	max_hp = stats["hp"]
	hp = stats["hp"]
	attacks = stats["attacks"]
	damage = stats["damage"]
	attack_radius = stats["attackRadius"]
	cooldown_ticks = int(stats["cooldownTicks"])
	if stats.has("projectileSpeed"):
		has_projectile = true
		projectile_speed = stats["projectileSpeed"]
	if stats.has("splashRadius"):
		splash_radius = stats["splashRadius"]


static func tower(p_slot: Dictionary, p_id: int) -> Fighter:
	var f := Fighter.new()
	f.kind = "tower"
	f.id = p_id
	f.slot = p_slot
	f.side = p_slot["side"]
	f._set_stats(SimCore.data("towers")[p_slot["kind"]])
	f.enabled = p_slot["kind"] == "side"
	for c in ArenaGrid.rect_cells(p_slot["area"]):
		f.cells.append(ArenaGrid.cell_center(c))
	f.pos = ArenaGrid.rect_center(p_slot["area"])
	return f


static func building(grid: BattleGrid, p_card: Dictionary, p_id: int, p_side: String, anchor: Vector2i, p_born: int) -> Fighter:
	var stats: Dictionary = p_card["building"]
	var f := Fighter.new()
	f.kind = "building"
	f.id = p_id
	f.side = p_side
	f.card = p_card
	f._set_stats(stats)
	f.area = ArenaGrid.building_footprint(anchor, int(stats["size"]))
	for c in ArenaGrid.rect_cells(f.area):
		f.cells.append(ArenaGrid.cell_center(c))
	f.born = p_born
	f.lifetime = SimCore.seconds_to_ticks(stats["lifetimeSeconds"])
	f.pos = ArenaGrid.rect_center(f.area)
	grid.occupy(f.area, true)
	return f


static func unit(p_card: Dictionary, p_id: int, p_side: String, p_member: int, origin: SimPos) -> Fighter:
	var stats: Dictionary = p_card["unit"]
	var f := Fighter.new()
	f.kind = "unit"
	f.id = p_id
	f.side = p_side
	f.card = p_card
	f.member = p_member
	f._set_stats(stats)
	f.movement = stats["movement"]
	f.speed = stats["speed"]
	f.aggro_radius = stats["aggroRadius"]
	f.radius = stats["radius"]
	f.pos = origin
	f.previous = origin
	return f


func is_structure() -> bool:
	return kind != "unit"


## Квадрат расстояния до ближайшей клетки здания или башни.
func structure_distance(from: SimPos) -> float:
	var best := INF
	for c in cells:
		best = minf(best, SimPos.dist2(from, c))
	return best


## Одна граница для подсветки и взрыва. У постройки достаточно одной клетки.
func in_radius(center: SimPos, r: float) -> bool:
	var squared := structure_distance(center) if is_structure() else SimPos.dist2(center, pos)
	return squared <= r * r


func can_hit(target_movement: String) -> bool:
	return attacks == "both" or attacks == target_movement
