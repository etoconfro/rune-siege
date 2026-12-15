import { describe, expect, it } from "vitest";
import {
  ArenaGrid,
  buildingFootprint,
  cellCenter,
  cellToWorld,
  isCellInside,
  isInsideArena,
  rectsOverlap,
  simToCell,
  simToWorld,
  worldToCell,
  worldToSim,
} from "./grid";

describe("координаты", () => {
  it("центр клетки (0,0) — левый нижний угол со смещением .5", () => {
    expect(cellCenter({ col: 0, row: 0 })).toEqual({ x: -8.5, y: -15.5 });
    expect(cellCenter({ col: 17, row: 31 })).toEqual({ x: 8.5, y: 15.5 });
  });

  it("клетка → центр → клетка возвращает ту же клетку для всего поля", () => {
    for (let row = 0; row < 32; row++) {
      for (let col = 0; col < 18; col++) {
        expect(simToCell(cellCenter({ col, row }))).toEqual({ col, row });
      }
    }
  });

  it("точки на границах попадают в крайние клетки, вне поля — null", () => {
    expect(simToCell({ x: -9, y: -16 })).toEqual({ col: 0, row: 0 });
    expect(simToCell({ x: 9, y: 16 })).toEqual({ col: 17, row: 31 });
    expect(simToCell({ x: 9.01, y: 0 })).toBeNull();
    expect(isInsideArena({ x: 0, y: -16.5 })).toBe(false);
  });

  it("мир Three.js: x = sim.x, z = -sim.y, y — высота", () => {
    expect(simToWorld({ x: 2, y: 5 }, 1)).toEqual({ x: 2, y: 1, z: -5 });
    expect(worldToSim({ x: 2, y: 7, z: -5 })).toEqual({ x: 2, y: 5 });
    const w = cellToWorld({ col: 3, row: 20 });
    expect(worldToCell(w)).toEqual({ col: 3, row: 20 });
  });

  it("проверка границ клетки", () => {
    expect(isCellInside({ col: 0, row: 0 })).toBe(true);
    expect(isCellInside({ col: 18, row: 0 })).toBe(false);
    expect(isCellInside({ col: -1, row: 5 })).toBe(false);
    expect(isCellInside({ col: 1.5, row: 5 })).toBe(false);
  });
});

describe("местность", () => {
  const grid = new ArenaGrid();

  it("река в рядах 15–16, мосты в колонках 3,4,13,14", () => {
    expect(grid.terrainAt({ col: 0, row: 15 })).toBe("river");
    expect(grid.terrainAt({ col: 3, row: 16 })).toBe("bridge");
    expect(grid.terrainAt({ col: 14, row: 15 })).toBe("bridge");
    expect(grid.terrainAt({ col: 8, row: 16 })).toBe("river");
  });

  it("6 башен, у противника — зеркальные", () => {
    expect(grid.towers).toHaveLength(6);
    const enemyKing = grid.towers.find((t) => t.side === "enemy" && t.kind === "king");
    expect(enemyKing?.area).toEqual({ col: 7, row: 27, width: 4, height: 4 });
    expect(grid.terrainAt({ col: 8, row: 28 })).toBe("tower");
    expect(grid.terrainAt({ col: 8, row: 2 })).toBe("tower");
  });

  it("мост проходим, река и башня — нет, за пределами поля — blocked", () => {
    expect(grid.isWalkable({ col: 3, row: 15 })).toBe(true);
    expect(grid.isWalkable({ col: 0, row: 15 })).toBe(false);
    expect(grid.isWalkable({ col: 8, row: 2 })).toBe(false);
    expect(grid.terrainAt({ col: 99, row: 0 })).toBe("blocked");
  });
});

describe("размещение", () => {
  const grid = new ArenaGrid();

  it("игрок ставит только на свою половину, не на башни, мост и реку", () => {
    expect(grid.canPlaceUnit({ col: 0, row: 0 }, "player")).toBe(true);
    expect(grid.canPlaceUnit({ col: 0, row: 14 }, "player")).toBe(true);
    expect(grid.canPlaceUnit({ col: 3, row: 15 }, "player")).toBe(false); // мост
    expect(grid.canPlaceUnit({ col: 0, row: 17 }, "player")).toBe(false); // чужая половина
    expect(grid.canPlaceUnit({ col: 8, row: 2 }, "player")).toBe(false); // башня
  });

  it("противник — зеркально", () => {
    expect(grid.canPlaceUnit({ col: 0, row: 31 }, "enemy")).toBe(true);
    expect(grid.canPlaceUnit({ col: 0, row: 14 }, "enemy")).toBe(false);
  });

  it("после разрушения боковой башни открываются 4 ряда за рекой на этой линии", () => {
    const left = new Set(["left"] as const);
    expect(grid.canPlaceUnit({ col: 2, row: 17 }, "player", left)).toBe(true);
    expect(grid.canPlaceUnit({ col: 2, row: 20 }, "player", left)).toBe(true);
    expect(grid.canPlaceUnit({ col: 2, row: 21 }, "player", left)).toBe(false);
    expect(grid.canPlaceUnit({ col: 12, row: 17 }, "player", left)).toBe(false); // другая линия
    expect(grid.canPlaceUnit({ col: 2, row: 14 }, "enemy", left)).toBe(true);
  });

  it("здания: вся площадь допустима и не пересекает другие здания", () => {
    expect(grid.canPlaceBuilding({ col: 6, row: 8 }, 2, "player")).toBe(true);
    expect(grid.canPlaceBuilding({ col: 6, row: 14 }, 2, "player")).toBe(false); // залезает в реку
    const other = buildingFootprint({ col: 7, row: 9 }, 2);
    expect(grid.canPlaceBuilding({ col: 6, row: 8 }, 2, "player", [other])).toBe(false);
    expect(grid.canPlaceBuilding({ col: 9, row: 8 }, 2, "player", [other])).toBe(true);
  });

  it("пересечение прямоугольников", () => {
    const a = { col: 0, row: 0, width: 2, height: 2 };
    expect(rectsOverlap(a, { col: 1, row: 1, width: 2, height: 2 })).toBe(true);
    expect(rectsOverlap(a, { col: 2, row: 0, width: 2, height: 2 })).toBe(false); // касание
  });

  it("заклинание — в любой точке арены", () => {
    expect(grid.canCastSpell({ x: 0, y: 12.3 })).toBe(true);
    expect(grid.canCastSpell({ x: 20, y: 0 })).toBe(false);
  });

  it("зона размещения игрока без бонусов: 15 рядов минус клетки башен", () => {
    expect(grid.placementCells("player")).toHaveLength(18 * 15 - 16 - 9 - 9);
  });
});
