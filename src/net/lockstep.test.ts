import { describe, expect, it } from "vitest";
import { INPUT_DELAY, Lockstep, type Frame } from "./lockstep";
import { Simulation } from "../sim/units";
import { cards } from "../sim/cards";
import { ArenaGrid } from "../shared/grid";

/** Два клиента, связанные «сетью» с ручной доставкой кадров. */
function pair() {
  const toGuest: Frame[] = [];
  const toHost: Frame[] = [];
  const host = new Lockstep("player", (f) => toGuest.push(f));
  const guest = new Lockstep("enemy", (f) => toHost.push(f));
  const deliver = () => {
    for (const f of toGuest.splice(0)) guest.receive(f);
    for (const f of toHost.splice(0)) host.receive(f);
  };
  return { host, guest, deliver };
}

describe("онлайн шаг в шаг", () => {
  it("первые тики идут без ожидания, дальше ждут кадр соперника", () => {
    const host = new Lockstep("player", () => {});
    for (let t = 0; t < INPUT_DELAY; t++) expect(host.step(t)).toEqual([]);
    expect(host.step(INPUT_DELAY)).toBeNull();
  });

  it("команда выполняется у обоих в один тик и в одном порядке", () => {
    const { host, guest, deliver } = pair();
    host.play({ type: "play_card", handIndex: 0, pos: { x: -3, y: -8 } });
    guest.play({ type: "play_card", handIndex: 1, pos: { x: 3, y: 8 } });
    const runs: [unknown, unknown][] = [];
    for (let t = 0; t <= INPUT_DELAY; t++) {
      const a = host.step(t);
      const b = guest.step(t);
      deliver();
      runs.push([a ?? host.step(t), b ?? guest.step(t)]);
    }
    for (const [a, b] of runs) expect(a).toEqual(b);
    const fired = runs[INPUT_DELAY]![0] as { side: string; tick: number }[];
    expect(fired.map((c) => c.side)).toEqual(["player", "enemy"]);
    expect(fired.every((c) => c.tick === INPUT_DELAY)).toBe(true);
  });

  it("две симуляции с одним seed и командами сети не расходятся", () => {
    const { host, guest, deliver } = pair();
    const seed = 1234;
    const a = new Simulation(new ArenaGrid(), seed);
    const b = new Simulation(new ArenaGrid(), seed);
    // Одинаковые руки у обеих копий: бойцы точно выйдут на поле, при любой колоде.
    const card = (id: string) => cards.find((c) => c.id === id)!;
    for (const s of [a, b]) {
      s.players.player.hand[0] = card("rune-guard");
      s.players.player.hand[1] = card("crossbowman");
      s.players.enemy.hand[2] = card("rune-guard");
    }
    for (let i = 0; i < 400; i++) {
      if (i === 10) host.play({ type: "play_card", handIndex: 0, pos: { x: -4.5, y: -6.5 } });
      if (i === 12) guest.play({ type: "play_card", handIndex: 2, pos: { x: 4.5, y: 6.5 } });
      if (i === 90) host.play({ type: "play_card", handIndex: 1, pos: { x: 4.5, y: -6.5 } });
      let ca = host.step(a.tickNumber);
      let cb = guest.step(b.tickNumber);
      deliver();
      ca ??= host.step(a.tickNumber);
      cb ??= guest.step(b.tickNumber);
      a.tick(ca!);
      b.tick(cb!);
    }
    const state = (s: Simulation) =>
      JSON.stringify([
        s.tickNumber,
        s.towers.map((t) => t.hp),
        s.units.map((u) => [u.id, u.hp, u.pos.x.toFixed(4), u.pos.y.toFixed(4)]),
      ]);
    expect(a.units.length).toBeGreaterThan(0);
    expect(state(a)).toBe(state(b));
  });
});
