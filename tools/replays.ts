/**
 * Реплеи-эталоны для Godot-версии (docs/GODOT_MIGRATION.md, этап G1).
 * Бот против бота, как в src/balance.ts. На каждый ход пишем команду, раз в 20 тиков —
 * снимок состояния. Godot-версия проигрывает те же команды и обязана совпасть строка в строку.
 * Дробные числа пишем битами (16 hex-знаков), чтобы не зависеть от печати чисел.
 */
import { Bot, botState } from "../src/ai/bot";
import { ArenaGrid, type SimPos } from "../src/shared/grid";
import type { GameCommand } from "../src/sim/core";
import { Simulation } from "../src/sim/units";

const view = new DataView(new ArrayBuffer(8));
export function bits(value: number): string {
  view.setFloat64(0, value, true);
  const hex = (n: number) => n.toString(16).padStart(8, "0");
  return hex(view.getUint32(4, true)) + hex(view.getUint32(0, true));
}
const int = (value: number) => {
  if (!Number.isInteger(value)) throw new Error("Ожидалось целое: " + value);
  return String(value);
};
const pos = (p: SimPos) => bits(p.x) + "," + bits(p.y);

export function snapshot(sim: Simulation): string {
  const side = (s: "player" | "enemy") => {
    const p = sim.players[s];
    return int(p.mana) + ":" + p.hand.map((c) => c.id).join(",");
  };
  return [
    int(sim.tickNumber),
    side("player"),
    side("enemy"),
    sim.towers.map((t) => int(t.hp) + (t.enabled ? "+" : "-")).join(","),
    sim.units.map((u) => `${u.id}:${int(u.hp)}:${pos(u.pos)}`).join(";"),
    sim.buildings.map((b) => `${b.id}:${int(b.hp)}`).join(";"),
    sim.spells.map((s) => `${s.id}@${s.detonateAt}`).join(";"),
    sim.projectiles.map((p) => `${p.id}>${p.target.id}@${p.impactAt}`).join(";"),
    String(sim.match.result),
  ].join("|");
}

export function record(seed: number) {
  const sim = new Simulation(new ArenaGrid(), seed);
  const bots = [new Bot("player", seed), new Bot("enemy", seed + 1)];
  const commands: string[] = [];
  const snapshots: string[] = [snapshot(sim)];
  while (!sim.match.result) {
    const batch: GameCommand[] = bots.flatMap((bot) => bot.decide(botState(sim, bot.side)));
    for (const c of batch) commands.push(`${c.tick}|${c.side}|${c.handIndex}|${pos(c.pos)}`);
    sim.tick(batch);
    if (sim.tickNumber % 20 === 0 || sim.match.result) snapshots.push(snapshot(sim));
  }
  return { seed, ticks: sim.tickNumber, winner: sim.match.result, commands, snapshots };
}
