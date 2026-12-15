import { expect, it } from "vitest";
import { ArenaGrid, cellCenter, type Side } from "../shared/grid";
import { Simulation } from "./units";
import { cards } from "./cards";
import type { GameCommand } from "./core";

const grid = new ArenaGrid();
function play(
  sim: Simulation,
  id: string,
  side: Side = "player",
  row = side === "player" ? 14 : 17,
  col = 3,
): GameCommand {
  const handIndex = sim.players[side].hand.findIndex((c) => c.id === id);
  expect(handIndex).toBeGreaterThanOrEqual(0);
  return {
    type: "play_card",
    tick: sim.tickNumber,
    side,
    handIndex,
    pos: cellCenter({ col, row }),
  };
}
function advance(sim: Simulation, n: number) {
  for (let i = 0; i < n; i++) sim.tick();
}

it("даёт обеим сторонам по мане каждые 56 тиков до 10", () => {
  const sim = new Simulation(grid);
  for (let tick = 0; tick <= 400; tick++) {
    const expected = Math.min(10, 5 + Math.floor(tick / 56));
    expect(sim.players.player.mana).toBe(expected);
    expect(sim.players.enemy.mana).toBe(expected);
    sim.tick();
  }
});

it("не списывает ману и не меняет руку при ошибке, проверяет остаток в том же тике", () => {
  const sim = new Simulation(grid);
  const player = sim.players.player;
  const command = play(sim, "stone-golem");
  const before = structuredClone(player);
  sim.tick([
    { ...command, handIndex: 4 },
    { ...command, handIndex: -1 },
    play(sim, "rat-pack", "player", 17),
  ]);
  expect(player).toEqual(before);
  sim.tick([play(sim, "stone-golem"), play(sim, "rat-pack")]);
  expect(player.mana).toBe(0);
  expect(sim.players.enemy.mana).toBe(5);
  expect(sim.units.map((u) => u.card.id)).toEqual(["stone-golem"]);
  const exhausted = structuredClone(player);
  sim.tick([play(sim, "rat-pack")]);
  expect(player).toEqual(exhausted);
});

it("заменяет только сыгранный слот и возвращает карту после четырёх следующих ходов", () => {
  const sim = new Simulation(grid);
  const p = sim.players.player;
  const initial = [...p.hand];
  const queue = [...p.deck, initial[1]!];
  for (const next of queue) {
    const played = p.hand[1]!;
    const command = play(sim, played.id, "player", 0);
    sim.tick([{ ...command, handIndex: 1 }]);
    expect(p.hand).toEqual([initial[0], next, ...initial.slice(2)]);
    expect(p.deck).toHaveLength(4);
    expect(p.deck.at(-1)).toEqual(played);
    advance(sim, 280);
  }
});

it("перемешивает две копии каждой карты воспроизводимо для обеих сторон", () => {
  const deal = (seed: number) => new Simulation(grid, seed).players;
  expect(deal(73)).toEqual(deal(73));
  expect(deal(73)).not.toEqual(deal(74));
  for (const p of Object.values(deal(73))) {
    expect(p.hand).toHaveLength(4);
    expect(p.deck).toHaveLength(4);
    for (const c of cards)
      expect([...p.hand, ...p.deck].filter((x) => x.id === c.id)).toHaveLength(2);
  }
});

it("призывает четыре крысы за две маны", () => {
  const sim = new Simulation(grid);
  sim.tick([play(sim, "rat-pack")]);
  expect(new Set(sim.units.map((u) => u.id)).size).toBe(4);
  expect(sim.units.every((u) => u.card.id === "rat-pack")).toBe(true);
  expect(sim.players.player.mana).toBe(3);
});

it("голем проходит мимо стража без ответного удара и атакует башню", () => {
  const sim = new Simulation(grid);
  sim.tick([play(sim, "stone-golem"), play(sim, "rune-guard", "enemy")]);
  const [golem, guard] = sim.units;
  advance(sim, 100);
  expect(golem!.hp).toBeLessThan(golem!.maxHp);
  expect(guard!.hp).toBe(guard!.maxHp);
  expect(golem!.readyAt).toBe(0);
  advance(sim, 60);
  expect(sim.towers.some((t) => t.side === "enemy" && t.hp < t.maxHp)).toBe(true);
});

it.each(["player", "enemy"] as const)(
  "открывает %s только четыре ряда на линии павшей башни",
  (side) => {
    const sim = new Simulation(grid);
    const tower = sim.towers.find((t) => t.side !== side && t.slot.lane === "left")!;
    const row = side === "player" ? 17 : 14;
    const direction = side === "player" ? 1 : -1;
    sim.tick([play(sim, "rune-guard", side, row), play(sim, "stone-golem", side)]);
    expect(sim.units).toHaveLength(1);
    while (tower.hp > 0 && sim.tickNumber < 500) {
      expect(sim.grid.canPlaceUnit({ col: 3, row }, side)).toBe(false);
      sim.tick();
    }
    expect(tower.hp).toBe(0);
    for (let i = 0; i < 5; i++) {
      expect(sim.grid.canPlaceUnit({ col: 3, row: row + i * direction }, side)).toBe(i < 4);
      expect(sim.grid.canPlaceUnit({ col: 14, row: row + i * direction }, side)).toBe(false);
    }
    sim.tick([play(sim, "rune-guard", side, row)]);
    expect(sim.units[1]?.previous).toEqual(cellCenter({ col: 3, row }));
  },
);

it("тестовый страж бесплатен и не обходит границы размещения", () => {
  const sim = new Simulation(grid);
  const before = structuredClone(sim.players);
  sim.spawnDebugGuard(cellCenter({ col: 3, row: 14 }));
  sim.spawnDebugGuard(cellCenter({ col: 3, row: 17 }));
  expect(sim.units.map((u) => u.card.id)).toEqual(["rune-guard"]);
  expect(sim.players).toEqual(before);
});
