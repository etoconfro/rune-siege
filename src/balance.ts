import { Bot, botState } from "./ai/bot";
import { ArenaGrid, type Side } from "./shared/grid";
import { cards } from "./sim/cards";
import { secondsToTicks, ticksToSeconds } from "./sim/core";
import { Simulation } from "./sim/units";
import rules from "./data/match.json";

const sides = ["player", "enemy"] as const;
const grid = new ArenaGrid();
type Plays = Record<Side, Record<string, number>>;

export function simulate(seed: number) {
  const sim = new Simulation(grid, seed);
  const bots = [new Bot("player", seed), new Bot("enemy", seed + 1)];
  const plays: Plays = { player: {}, enemy: {} };
  let first: number | null = null;
  while (!sim.match.result) {
    const commands = bots.flatMap((bot) => bot.decide(botState(sim, bot.side)));
    for (const { side, handIndex } of commands) {
      const id = sim.players[side].hand[handIndex]!.id;
      plays[side][id] = (plays[side][id] ?? 0) + 1;
    }
    sim.tick(commands);
    if (first === null && sim.towers.some((t) => t.hp === 0)) first = sim.tickNumber;
  }
  return {
    seed,
    ticks: sim.tickNumber,
    first,
    destroyed: sim.towers.filter((t) => t.hp === 0).length,
    overtime: sim.match.overtime,
    winner: sim.match.result,
    plays,
  };
}
type Game = ReturnType<typeof simulate>;
function duration(ticks: number) {
  const seconds = Math.round(ticksToSeconds(ticks));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
function percent(wins: number, total: number) {
  return total ? ((100 * wins) / total).toFixed(1) + "%" : "—";
}

export function report(games: Game[]) {
  const avg = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const rate = (fn: (game: Game) => boolean) => percent(games.filter(fn).length, games.length);
  const first = games.flatMap((g) => (g.first === null ? [] : [g.first]));
  const rows = [
    ["Матчей", games.length],
    ["Средняя длительность", duration(avg(games.map((g) => g.ticks)))],
    ["Дошли до 3:00", rate((g) => g.ticks >= secondsToTicks(rules.durationSeconds))],
    ["Овертаймы", rate((g) => g.overtime)],
    ["Ничьи", rate((g) => g.winner === "draw")],
    ["Разрушено башен за матч", avg(games.map((g) => g.destroyed)).toFixed(2)],
    ["До первой башни", first.length ? duration(avg(first)) + " (n=" + first.length + ")" : "—"],
    ["Победы игрока", rate((g) => g.winner === "player")],
    ["Победы противника", rate((g) => g.winner === "enemy")],
  ];
  // Для каждой стороны учитываем всех лидеров по розыгрышам, включая равенство.
  for (const card of cards) {
    let wins = 0,
      total = 0;
    for (const g of games)
      for (const side of sides) {
        const counts = g.plays[side];
        if (counts[card.id] && counts[card.id] === Math.max(...Object.values(counts))) {
          total++;
          if (g.winner === side) wins++;
        }
      }
    rows.push([
      "Победы с самой частой картой · " + card.name,
      percent(wins, total) + " (" + wins + "/" + total + ")",
    ]);
  }
  return [
    "| Метрика | Значение |",
    "|---|---:|",
    ...rows.map((row) => "| " + row.join(" | ") + " |"),
  ].join("\n");
}
