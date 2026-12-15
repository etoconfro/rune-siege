import { cards } from "./cards";
import { it, expect } from "vitest";
import { ArenaGrid, cellCenter, type Side } from "../shared/grid";
import { Simulation } from "./units";
import { createTower } from "./combat";
import { Match } from "./match";

const grid = new ArenaGrid();
function fixtures() {
  const match = new Match();
  const towers = grid.towers.map((slot, i) => createTower(slot, i, grid.cfg));
  function until(tick: number) {
    for (let i = match.tick; i < tick && !match.result; i++) match.finishTick(towers);
  }
  function destroy(side: Side) {
    const tower = towers.find((t) => t.side === side && t.hp > 0 && t.slot.kind === "side")!;
    tower.hp = 0;
    match.destroyed(tower);
  }
  return { match, towers, until, destroy };
}

it("считает 3 минуты, ускоряет обеим сторонам ману на последней минуте и в овертайме", () => {
  const sim = new Simulation(grid);
  const { match, players } = sim;
  expect(match.secondsLeft).toBe(180);
  for (let i = 0; i < 2399; i++) sim.tick();
  expect(match.secondsLeft).toBe(61);
  expect(match.doubleMana).toBe(false);
  sim.tick();
  expect(match.secondsLeft).toBe(60);
  expect(match.doubleMana).toBe(true);
  players.player.mana = players.enemy.mana = 0;
  // К моменту ускорения уже накоплено 48 из 56 долей.
  for (let i = 0; i < 3; i++) sim.tick();
  expect(players.player.mana).toBe(0);
  sim.tick();
  expect(players.player.mana).toBe(1);
  for (let i = 0; i < 27; i++) sim.tick();
  expect(players.enemy.mana).toBe(1);
  sim.tick();
  expect(players.enemy.mana).toBe(2);
  for (let i = sim.tickNumber; i < 3599; i++) sim.tick();
  expect(match.secondsLeft).toBe(1);
  expect(match.overtime).toBe(false);
  sim.tick();
  expect(match.overtime).toBe(true);
  expect(match.doubleMana).toBe(true);
  expect(match.secondsLeft).toBe(60);
});

it.each(["player", "enemy"] as const)(
  "начисляет по короне и определяет победу %s по времени",
  (winner) => {
    const { match, until, destroy } = fixtures();
    const loser = winner === "player" ? "enemy" : "player";
    destroy(loser);
    expect(match.crowns[winner]).toBe(1);
    destroy(loser);
    destroy(winner);
    expect(match.crowns[winner]).toBe(2);
    until(3599);
    expect(match.result).toBeNull();
    until(3600);
    expect(match.result).toBe(winner);
    expect(match.overtime).toBe(false);
    expect(match.secondsLeft).toBe(0);
  },
);

it.each(["player", "enemy"] as const)(
  "первая разрушенная башня в овертайме приносит победу %s",
  (winner) => {
    const { match, until, destroy } = fixtures();
    destroy("player");
    destroy("enemy");
    until(3600);
    expect(match.result).toBeNull();
    expect(match.overtime).toBe(true);
    destroy(winner === "player" ? "enemy" : "player");
    expect(match.result).toBe(winner);
    expect(match.crowns[winner]).toBe(2);
  },
);

it.each([
  [30, 40, "player"],
  [60, 40, "enemy"],
  [40, 40, "draw"],
] as const)("после овертайма сравнивает максимум потерь %i и %i", (blue, red, result) => {
  const { match, towers, until, destroy } = fixtures();
  destroy("player");
  destroy("enemy");
  for (const t of towers) {
    if (t.hp === 0) continue;
    if (t.side === "player") t.hp -= blue;
    else if (t.slot.kind === "side") t.hp -= red;
  }
  until(4799);
  expect(match.result).toBeNull();
  until(4800);
  expect(match.result).toBe(result);
  expect(match.secondsLeft).toBe(0);
});

it("после ничьей останавливает время, ману и приём команд", () => {
  const sim = new Simulation(grid);
  for (let i = 0; i < 4800; i++) sim.tick();
  expect(sim.match.result).toBe("draw");
  const snapshot = structuredClone(sim.players);
  sim.tick([
    {
      type: "play_card",
      tick: 4800,
      handIndex: 0,
      side: "player",
      pos: cellCenter({ col: 3, row: 14 }),
    },
  ]);
  expect(sim.tickNumber).toBe(4800);
  expect(sim.players).toEqual(snapshot);
  expect(sim.units).toHaveLength(0);
});

it("в овертайме второй юнит того же тика уже не может сравнять счёт", () => {
  const sim = new Simulation(grid);
  for (let i = 0; i < 3600; i++) sim.tick();
  const golem = cards.find((c) => c.id === "stone-golem")!;
  if (golem.type !== "unit") throw new Error("Ожидался голем");
  const lethal = {
    ...golem,
    unit: { ...golem.unit, damage: Math.max(...sim.towers.map((t) => t.maxHp)) },
  };
  const commands = (["player", "enemy"] as const).map((side) => {
    sim.players[side].hand[0] = lethal;
    return {
      type: "play_card" as const,
      side,
      tick: 3600,
      handIndex: 0,
      pos: cellCenter({ col: side === "player" ? 3 : 14, row: side === "player" ? 14 : 17 }),
    };
  });
  sim.tick(commands);
  for (let i = 0; i < 400 && !sim.match.result; i++) sim.tick();
  expect(sim.match.result).toBe("player");
  expect(sim.match.crowns).toEqual({ player: 1, enemy: 0 });
  expect(sim.towers.every((t) => t.side !== "player" || t.hp === t.maxHp)).toBe(true);
});
