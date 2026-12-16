import { it, expect } from "vitest";
import { simulate, report } from "./balance";
import { ArenaGrid, cellCenter } from "./shared/grid";
import { Simulation } from "./sim/units";
import { cards } from "./sim/cards";
import { secondsToTicks } from "./sim/core";

it("повторяет результат и статистику розыгрышей по seed", () => {
  const first = simulate(41);
  expect(simulate(41)).toEqual(first);
  expect(Object.keys(first.plays.player).length).toBeGreaterThan(0);
  expect(Object.keys(first.plays.enemy).length).toBeGreaterThan(0);
});

it("считает всех лидеров стороны, пропускает матчи без потерь в среднем времени до первой башни", () => {
  const table = report([
    {
      seed: 1,
      winner: "player",
      ticks: secondsToTicks(180),
      overtime: false,
      first: secondsToTicks(70),
      destroyed: 1,
      plays: { player: { "rat-pack": 3, "rune-guard": 3 }, enemy: { "rat-pack": 1 } },
    },
    {
      seed: 2,
      winner: "draw",
      ticks: secondsToTicks(240),
      overtime: true,
      first: null,
      destroyed: 0,
      plays: { player: {}, enemy: {} },
    },
  ]);
  expect(table).toContain("1:10 (n=1)");
  expect(table).toContain("Крысиная свора | 50.0% (1/2)");
  expect(table).toContain("Рунный страж | 100.0% (1/1)");
  expect(table).toContain("Арбалетчик | —");
});

it.each(cards.filter((c) => c.type === "unit"))(
  "одна карта «$name» у моста против полной боковой башни",
  (card) => {
    const sim = new Simulation(new ArenaGrid());
    const tower = sim.towers.find((t) => t.side === "enemy" && t.slot.lane === "left")!;
    sim.players.player.hand[0] = card;
    sim.players.player.mana = 10;
    const handIndex = 0;
    sim.tick([
      {
        type: "play_card",
        side: "player",
        tick: 0,
        handIndex,
        pos: cellCenter({ col: 3, row: 14 }),
      },
    ]);
    expect(sim.units).toHaveLength(card.count);
    let firstHit = 0;
    while (sim.units.length && tower.hp > 0 && !sim.match.result) {
      sim.tick();
      if (!firstHit && tower.hp < tower.maxHp) firstHit = sim.tickNumber;
    }
    if (card.id === "stone-golem") {
      expect(tower.hp).toBe(0);
      expect(sim.tickNumber - firstHit).toBeGreaterThanOrEqual(secondsToTicks(20));
    } else expect(tower.hp).toBeGreaterThan(0);
  },
);
