import { expect, it } from "vitest";
import { ArenaGrid } from "../shared/grid";
import { cards } from "../sim/cards";
import { Simulation } from "../sim/units";
import { Contacts } from "./contacts";

it("после убийства первым стрелком второй поворачивается к новой цели в том же тике", () => {
  const sim = new Simulation(new ArenaGrid(), 42);
  for (const side of ["player", "enemy"] as const) {
    const player = sim.players[side];
    player.mana = 10;
    player.hand.fill(cards.find((c) => c.id === "crossbowman")!);
  }
  const target = sim.players.enemy.hand[2]!;
  if (target.type !== "unit") throw Error("Нет стрелка");
  sim.players.enemy.hand[2] = { ...target, unit: { ...target.unit, hp: 1 } };
  sim.tick(
    (["player", "player", "enemy", "enemy"] as const).map((side, i) => ({
      type: "play_card" as const,
      tick: 0,
      side,
      handIndex: i,
      pos: { x: [0.5, 1.5, 0.5, 3.5][i]!, y: side === "player" ? -1.5 : 1.5 },
    })),
  );
  const [a, b, first, next] = sim.units;
  if (!a || !b || !first || !next) throw Error("Нет бойцов");
  while (sim.tickNumber < a.deployUntil) sim.tick();
  const contacts = new Contacts();
  contacts.before(sim.units, sim.towers, [], sim.tickNumber);
  sim.tick();
  const hp = next.hp;
  // На медленном устройстве до кадра может пройти ещё один тик.
  contacts.before(sim.units, sim.towers, [], sim.tickNumber);
  sim.tick();
  contacts.collect();
  expect(sim.units).not.toContain(first);
  expect(contacts.hits.get(a.id)?.victim).toBe(first.id);
  expect(contacts.hits.get(b.id)?.victim).toBe(next.id);
  expect(contacts.hits.get(a.id)?.lethal).toBe(true);
  expect(contacts.hits.get(b.id)?.lethal).toBe(false);
  expect(next.hp).toBe(hp);
  contacts.endFrame();
  expect(contacts.hits.size).toBe(0);
  expect(contacts.damaged.size).toBe(0);
});
