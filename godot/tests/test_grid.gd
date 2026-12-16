extends TestCase
## Те же значения, что в src/shared/grid.test.ts.


func test_cell_center() -> void:
	var a := ArenaGrid.cell_center(Vector2i(0, 0))
	check_eq([a.x, a.y], [-8.5, -15.5])
	var b := ArenaGrid.cell_center(Vector2i(17, 31))
	check_eq([b.x, b.y], [8.5, 15.5])


func test_world_axes() -> void:
	check_eq(ArenaGrid.sim_to_world(SimPos.new(2, 5)), Vector3(2, 0, -5))
	check_eq(ArenaGrid.sim_to_cell(SimPos.new(9, 16)), Vector2i(17, 31))
	check_eq(ArenaGrid.sim_to_cell(SimPos.new(9.1, 0)), Vector2i(-1, -1))


func test_terrain() -> void:
	var g := ArenaGrid.new()
	check_eq(g.terrain_at(Vector2i(0, 15)), "river")
	check_eq(g.terrain_at(Vector2i(3, 16)), "bridge")
	check_eq(g.terrain_at(Vector2i(0, 0)), "ground")
	check_eq(g.terrain_at(Vector2i(7, 1)), "tower")
	check_eq(g.terrain_at(Vector2i(18, 0)), "blocked")


func test_enemy_towers_mirror() -> void:
	var towers := ArenaGrid.all_towers()
	check_eq(towers[3]["area"], Rect2i(7, 27, 4, 4))
	check_eq(towers[3]["side"], "enemy")
