import { expect, it } from "vitest";
import { ArenaGrid, cellCenter, simToCell, laneOfCol } from "../shared/grid";
import { Simulation } from "../sim/units";
import { cards } from "../sim/cards";
import type { GameCommand } from "../sim/core";
import { Bot, botState } from "./bot";

function setup() {
  const sim = new Simulation(new ArenaGrid());
  const bot = new Bot("enemy", 81);
  sim.players.enemy.hand.splice(0, 4, ...cards);
  return { sim, bot };
}
function next(sim: Simulation, bot: Bot) {
  for (let i = 0; i <= 30; i++) {
    const [cmd] = bot.decide(botState(sim, bot.side));
    if (cmd) {
      expect(i).toBeGreaterThanOrEqual(10);
      return cmd;
    }
    sim.tick();
  }
  throw new Error("Бот не ответил за 1,5 секунды");
}

it.each([
  ["rat-pack", "rune-guard"],
  ["stone-golem", "crossbowman"],
])("защищается от %s картой %s после задержки", (id, response) => {
  const { sim, bot } = setup();
  const handIndex = sim.players.player.hand.findIndex((c) => c.id === id);
  sim.tick([
    { type: "play_card", side: "player", handIndex, tick: 0, pos: cellCenter({ col: 3, row: 14 }) },
  ]);
  while (sim.tickNumber < 100 && !sim.grid.isOwnHalf(simToCell(sim.units[0]!.pos)!, "enemy")) {
    expect(bot.decide(botState(sim, "enemy"))).toEqual([]);
    sim.tick();
  }
  const cmd = next(sim, bot);
  expect(sim.players.enemy.hand[cmd.handIndex]!.id).toBe(response);
  const threat = sim.units[0]!.pos;
  expect(Math.hypot(cmd.pos.x - threat.x, cmd.pos.y - threat.y)).toBeLessThanOrEqual(3);
  expect(sim.grid.canPlaceUnit(simToCell(cmd.pos)!, "enemy")).toBe(true);
  sim.tick([cmd]);
  expect(sim.units.some((u) => u.side === "enemy" && u.card.id === response)).toBe(true);
});

it("не играет без маны даже в защите", () => {
  const { sim, bot } = setup();
  sim.tick([
    {
      type: "play_card",
      side: "player",
      handIndex: 2,
      tick: 0,
      pos: cellCenter({ col: 3, row: 14 }),
    },
  ]);
  for (let i = 0; i < 95; i++) {
    expect(bot.decide({ ...botState(sim, "enemy"), mana: 0 })).toEqual([]);
    sim.tick();
  }
  expect(sim.units[0]!.pos.y).toBeGreaterThan(1);
});

it("атакует слабую линию с 8 маны, за големом отправляет поддержку", () => {
  const { sim, bot } = setup();
  const state = botState(sim, "enemy");
  const towers = state.towers.map((t) =>
    t.side === "player" && t.slot.lane === "right" ? { ...t, hp: 1 } : t,
  );
  for (let tick = 0; tick < 40; tick++)
    expect(bot.decide({ ...state, towers, mana: 7, tick })).toEqual([]);
  sim.players.enemy.mana = 8;
  let command: GameCommand | undefined;
  for (let i = 0; i <= 30 && !command; i++) {
    [command] = bot.decide({ ...botState(sim, "enemy"), towers });
    if (!command) sim.tick();
  }
  const start = simToCell(command!.pos)!;
  expect(laneOfCol(start.col)).toBe("right");
  expect(start.row).toBeGreaterThan(17);
  sim.tick([command!]);
  expect(sim.units[0]!.card.id).toBe("stone-golem");
  expect(sim.players.enemy.mana).toBe(3);
  const support = next(sim, bot);
  expect(support.pos.y).toBeGreaterThan(sim.units[0]!.pos.y);
  expect(laneOfCol(simToCell(support.pos)!.col)).toBe("right");
  expect(sim.players.enemy.hand[support.handIndex]!.id).toBe("crossbowman");
});

it("при одинаковом seed боты проводят одинаковый матч только допустимыми командами", () => {
  function run(seed: number) {
    const sim = new Simulation(new ArenaGrid(), seed);
    const bots = [new Bot("player", seed), new Bot("enemy", seed + 1)];
    const history: GameCommand[] = [];
    for (let i = 0; i < 4800 && !sim.match.result; i++) {
      const commands = bots.flatMap((bot) => bot.decide(botState(sim, bot.side)));
      for (const cmd of commands) {
        const player = sim.players[cmd.side];
        expect(cmd.tick).toBe(i);
        expect(player.hand[cmd.handIndex]!.cost).toBeLessThanOrEqual(player.mana);
        expect(sim.grid.canPlaceUnit(simToCell(cmd.pos)!, cmd.side)).toBe(true);
      }
      history.push(...commands);
      sim.tick(commands);
    }
    expect(sim.match.result).not.toBeNull();
    expect(history.some((c) => c.side === "enemy")).toBe(true);
    expect(history.some((c) => c.side === "player")).toBe(true);
    return {
      history,
      match: sim.match,
      towers: sim.towers,
      units: sim.units,
      players: sim.players,
    };
  }
  expect(run(917)).toEqual(run(917));
});

it("без голема играет у моста и не меняет состояние до обработки команды", () => {
  const { sim, bot } = setup();
  const player = sim.players.enemy;
  player.hand.fill(cards.find((c) => c.id === "rune-guard")!);
  player.mana = 8;
  const before = structuredClone(player);
  const command = next(sim, bot);
  const cell = simToCell(command.pos)!;
  expect(cell.row).toBe(17);
  expect(sim.grid.cfg.bridgeCols).toContain(cell.col);
  expect(player).toEqual(before);
  expect(sim.units).toHaveLength(0);
  sim.tick([command]);
  expect(player.mana).toBe(5);
});

it("вместо недоступного арбалетчика посылает свору против голема", () => {
  const { sim, bot } = setup();
  sim.tick([
    {
      type: "play_card",
      side: "player",
      handIndex: 2,
      tick: 0,
      pos: cellCenter({ col: 3, row: 14 }),
    },
  ]);
  for (let i = 0; i < 56; i++) sim.tick();
  sim.players.enemy.mana = 2;
  const command = next(sim, bot);
  expect(sim.players.enemy.hand[command.handIndex]!.id).toBe("rat-pack");
});

it("использует голема как щит против арбалетчика и не дублирует защиту в радиусе удара", () => {
  const { sim, bot } = setup();
  const handIndex = sim.players.player.hand.findIndex((c) => c.id === "crossbowman");
  sim.tick([
    { type: "play_card", side: "player", handIndex, tick: 0, pos: cellCenter({ col: 3, row: 14 }) },
  ]);
  const archer = { ...sim.units[0]!, pos: cellCenter({ col: 3, row: 18 }) };
  const defender = { ...archer, side: "enemy" as const, id: archer.id + 1 };
  const state = botState(sim, "enemy");
  for (let tick = 0; tick <= 30; tick++)
    expect(bot.decide({ ...state, tick, units: [archer, defender] })).toEqual([]);
  const moves = [];
  for (let tick = 31; tick <= 61; tick++)
    moves.push(...bot.decide({ ...state, tick, units: [archer] }));
  expect(state.hand[moves[0]!.handIndex]!.id).toBe("stone-golem");
});
