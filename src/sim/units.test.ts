import { cards } from "./cards";
import { expect, it } from "vitest";
import {
  ArenaGrid,
  cellCenter,
  laneOfCol,
  simToCell,
  type GridPos,
  type Side,
} from "../shared/grid";
import { TICK_RATE, type GameCommand } from "./core";
import { Simulation } from "./units";

const grid = new ArenaGrid();
function groundBattle(arena: ArenaGrid) {
  const sim = new Simulation(arena, undefined, { instantDeploy: true });
  for (const p of Object.values(sim.players)) p.hand[0] = cards.find((c) => c.id === "rune-guard")!;
  return sim;
}
function spawn(cell: GridPos, side: Side = "player"): GameCommand {
  return { type: "play_card", tick: 0, side, handIndex: 0, pos: cellCenter(cell) };
}

it.each([
  { col: 3, row: 5 },
  { col: 0, row: 15 },
  { col: 3, row: 16 },
  { col: 4, row: 18 },
  { col: 9, row: 2 },
])("с башни, реки, моста и чужой половины (%o) боец встаёт в ближайшую клетку", (target) => {
  const sim = groundBattle(grid);
  sim.tick([spawn(target)]);
  expect(sim.units).toHaveLength(1);
  const cell = simToCell(sim.units[0]!.pos)!;
  expect(grid.canPlaceUnit(cell, "player")).toBe(true);
  const distance = (c: GridPos) => (c.col - target.col) ** 2 + (c.row - target.row) ** 2;
  const nearest = Math.min(...grid.placementCells("player").map(distance));
  expect(distance(cell)).toBe(nearest);
});

it("игнорирует команду другого тика", () => {
  const sim = groundBattle(grid);
  sim.tick([{ ...spawn({ col: 4, row: 10 }), tick: 1 }]);
  expect(sim.units).toHaveLength(0);
});

it("в ближнем бою бойцы стоят на расстоянии, а не друг в друге", () => {
  const sim = groundBattle(grid);
  sim.tick([spawn({ col: 4, row: 13 }), spawn({ col: 4, row: 18 }, "enemy")]);
  for (let i = 0; i < 4 * TICK_RATE; i++) sim.tick();
  const [a, b] = sim.units;
  const d = Math.hypot(a!.pos.x - b!.pos.x, a!.pos.y - b!.pos.y);
  expect(a!.hp).toBeLessThan(a!.maxHp);
  expect(d).toBeGreaterThan(a!.radius + b!.radius + 0.3);
});

it("бойца можно поставить поверх своего — они расступаются", () => {
  const sim = groundBattle(grid);
  sim.tick([spawn({ col: 4, row: 10 })]);
  sim.players.player.mana = 10;
  sim.players.player.hand[0] = cards.find((c) => c.id === "rune-guard")!;
  sim.tick([{ ...spawn({ col: 4, row: 10 }), tick: 1 }]);
  expect(sim.units).toHaveLength(2);
  for (let i = 0; i < 6; i++) sim.tick();
  const [a, b] = sim.units;
  expect(Math.hypot(a!.pos.x - b!.pos.x, a!.pos.y - b!.pos.y)).toBeGreaterThan(
    (a!.radius + b!.radius) * 0.9,
  );
});

it("за секунду проходит заданное расстояние без потерь на границах клеток", () => {
  const sim = groundBattle(grid);
  const command = spawn({ col: 3, row: 13 });
  sim.tick([command]);
  const unit = sim.units[0]!;
  expect(unit.hp).toBeGreaterThan(0);
  expect(unit.previous).toEqual(command.pos);
  for (let i = 1; i < TICK_RATE; i++) sim.tick();
  expect(unit.pos.y - command.pos.y).toBeCloseTo(unit.speed);
});

it.each(["player", "enemy"] as const)(
  "из каждой разрешённой клетки %s проходит по своему мосту и останавливается у башни",
  (side) => {
    for (const start of grid.placementCells(side)) {
      const sim = groundBattle(grid);
      sim.tick([spawn(start, side)]);
      const unit = sim.units[0]!;
      const bridgeRows = new Set<number>();
      for (let i = 0; i < 60 * TICK_RATE; i++) {
        const cell = simToCell(unit.pos)!;
        if (!grid.isWalkable(cell))
          throw new Error(`Недопустимый маршрут из ${start.col}, ${start.row}`);
        if (grid.terrainAt(cell) === "bridge") {
          bridgeRows.add(cell.row);
          if (laneOfCol(cell.col) !== laneOfCol(start.col)) throw new Error("Чужая линия");
        }
        sim.tick();
        if (unit.pos === unit.previous) break;
      }
      expect(bridgeRows).toEqual(new Set(grid.cfg.riverRows));
      const col = Math.max(3, Math.min(4, start.col));
      const expectedCol = start.col < 9 ? col : Math.max(13, Math.min(14, start.col));
      // Боец останавливается, как только достаёт башню (дальность — от края до края),
      // то есть не дальше клетки у башни и не ближе полклетки до неё.
      const stop = cellCenter({ col: expectedCol, row: side === "player" ? 24 : 7 });
      const gap = Math.hypot(unit.pos.x - stop.x, unit.pos.y - stop.y);
      expect(gap).toBeLessThan(0.6);
      expect(unit.previous).toEqual(unit.pos);
    }
  },
);

it("выбирает ближайшую башню даже без боковой на своей линии", () => {
  const arena = new ArenaGrid({
    ...grid.cfg,
    playerTowers: grid.cfg.playerTowers.filter((t) => t.lane !== "left"),
  });
  const sim = groundBattle(arena);
  sim.tick([spawn({ col: 4, row: 14 })]);
  const king = sim.towers.find((t) => t.side === "enemy" && t.slot.kind === "king")!;
  for (let i = 0; i < 30 * TICK_RATE && king.hp === king.maxHp; i++) sim.tick();
  expect(king.hp).toBeLessThan(king.maxHp);
  const stop = cellCenter({ col: 7, row: 26 });
  expect(Math.hypot(sim.units[0]!.pos.x - stop.x, sim.units[0]!.pos.y - stop.y)).toBeLessThan(0.6);
});

it("время появления: боец стоит и не бьёт, пока не появится, а потом идёт", () => {
  const sim = new Simulation(grid);
  sim.players.player.hand[0] = cards.find((c) => c.id === "rune-guard")!;
  const command = spawn({ col: 3, row: 13 });
  sim.tick([command]);
  const unit = sim.units[0]!;
  expect(unit.deployTicks).toBe(TICK_RATE * unit.card.unit.deploySeconds);
  while (sim.tickNumber < unit.deployUntil) {
    expect(unit.pos).toEqual(command.pos);
    sim.tick();
  }
  for (let i = 0; i < 5; i++) sim.tick();
  expect(unit.pos).not.toEqual(command.pos);
});

it("путь сглажен: боец идёт к мосту наискосок, а не лесенкой по клеткам", () => {
  const sim = groundBattle(grid);
  const command = spawn({ col: 8, row: 12 });
  sim.tick([command]);
  const unit = sim.units[0]!;
  const steps: { x: number; y: number }[] = [];
  for (let i = 0; i < TICK_RATE * 2; i++) {
    sim.tick();
    steps.push({ x: unit.pos.x - unit.previous.x, y: unit.pos.y - unit.previous.y });
  }
  // Лесенка — это чередование шагов строго по x и строго по y. Сглаженный путь идёт
  // наискосок: оба смещения ненулевые почти на каждом шаге.
  const diagonal = steps.filter((s) => Math.abs(s.x) > 1e-4 && Math.abs(s.y) > 1e-4);
  expect(diagonal.length).toBeGreaterThan(steps.length * 0.6);
});
