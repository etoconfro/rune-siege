extends TestCase
## Те же значения, что в src/shared/grid.test.ts.


func test_cell_center() -> void:
	check_eq(Grid.cell_center(Vector2i(0, 0)), Vector2(-8.5, -15.5))
	check_eq(Grid.cell_center(Vector2i(17, 31)), Vector2(8.5, 15.5))


func test_world_axes() -> void:
	check_eq(Grid.sim_to_world(Vector2(2, 5)), Vector3(2, 0, -5))
	check_eq(Grid.world_to_sim(Vector3(2, 0, -5)), Vector2(2, 5))


func test_terrain() -> void:
	check_eq(Grid.terrain(Vector2i(0, 15)), "river")
	check_eq(Grid.terrain(Vector2i(3, 16)), "bridge")
	check_eq(Grid.terrain(Vector2i(0, 0)), "ground")
	check_eq(Grid.terrain(Vector2i(18, 0)), "blocked")


func test_enemy_towers_mirror() -> void:
	check_eq(Grid.mirror_rect(Rect2i(7, 1, 4, 4)), Rect2i(7, 27, 4, 4))
