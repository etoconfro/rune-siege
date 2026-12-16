import { expect, it } from "vitest";
import towers from "../data/towers.json";
import { cards } from "./cards";
import { ArenaGrid, cellCenter, rectCells, simToCell, type Side } from "../shared/grid";
import { type GameCommand } from "./core";
import { Simulation } from "./units";
import { distanceSquared } from "./navigation";

const grid = new ArenaGrid();
const guard = cards.find((c) => c.id === "rune-guard")!;
if (guard.type !== "unit") throw new Error("Ожидался страж");
const stats = guard.unit;
// Изолируем боевые сценарии от перемешивания и стоимости карт.
function battle(arena: ArenaGrid, units = { player: stats, enemy: stats }) {
  const sim = new Simulation(arena, undefined, { instantDeploy: true });
  for (const side of ["player", "enemy"] as const) {
    const card = { ...guard, cost: 0, unit: units[side] };
    sim.players[side].hand.fill(card);
    sim.players[side].deck.fill(card);
  }
  return sim;
}
function spawn(side: Side, col = 3, tick = 0): GameCommand {
  return {
    type: "play_card",
    handIndex: 0,
    tick,
    side,
    pos: cellCenter({ col, row: side === "player" ? 14 : 17 }),
  };
}
function until(sim: Simulation, done: () => boolean) {
  for (let i = 0; i < 500 && !done(); i++) sim.tick();
  expect(done()).toBe(true);
}

it("после первого удара выдерживает ровно cooldownTicks между ударами", () => {
  const sim = battle(grid);
  sim.tick([spawn("player"), spawn("enemy")]);
  const [player, enemy] = sim.units;
  until(sim, () => enemy!.hp < enemy!.maxHp);
  expect(enemy!.hp).toBe(enemy!.maxHp - player!.damage);
  for (let i = 1; i < player!.cooldownTicks; i++) sim.tick();
  expect(enemy!.hp).toBe(enemy!.maxHp - player!.damage);
  sim.tick();
  expect(enemy!.hp).toBe(enemy!.maxHp - 2 * player!.damage);
});

it("сильнейший побеждает, погибший исчезает и его ID не выдаётся повторно", () => {
  const sim = battle(grid, { player: { ...stats, damage: stats.hp }, enemy: stats });
  sim.tick([spawn("player"), spawn("enemy")]);
  const [winner, loser] = sim.units;
  until(sim, () => sim.units.length === 1);
  expect(sim.units[0]).toBe(winner);
  expect(loser!.hp).toBe(0);
  // Кто первым дошёл на дистанцию удара, зависит от порядка хода; хватает одного ответного удара.
  expect(winner!.hp).toBeGreaterThanOrEqual(winner!.maxHp - stats.damage);
  const before = winner!.pos;
  sim.tick([spawn("enemy", 14, sim.tickNumber)]);
  expect(sim.units[1]!.id).toBeGreaterThan(loser!.id);
  expect(winner!.pos.y).toBeGreaterThan(before.y);
});

it("при равных расстояниях атакует меньший ID, погибший не отвечает в том же тике", () => {
  const lethal = { ...stats, attackRadius: 3.5, damage: stats.hp };
  const sim = battle(grid, { player: lethal, enemy: lethal });
  // Два врага на равном расстоянии слева и справа: на одну клетку двоих не поставить.
  sim.tick([spawn("player"), spawn("enemy", 2), spawn("enemy", 4)]);
  expect(sim.units.map((u) => u.side)).toEqual(["enemy"]);
  expect(sim.units[0]!.id).toBe(sim.towers.length + 3);
});

it("выбирает ближайшего врага и не заходит в воду при погоне", () => {
  const ranged = { ...stats, attackRadius: 3.5 };
  const sim = battle(grid, { player: ranged, enemy: stats });
  sim.tick([spawn("player"), spawn("enemy", 4), spawn("enemy", 3)]);
  expect(sim.units[1]!.hp).toBe(stats.hp);
  expect(sim.units[2]!.hp).toBe(stats.hp - stats.damage);
  const chase = battle(grid);
  chase.tick([spawn("player", 1), spawn("enemy", 1)]);
  until(chase, () => chase.units.some((u) => u.hp < stats.hp));
  for (const u of chase.units) expect(grid.isWalkable(simToCell(u.pos)!)).toBe(true);
});

it("сворачивает с маршрута на границе агро, игнорирует цель чуть дальше", () => {
  const stationary = { ...stats, speed: 0 };
  function run(aggroRadius: number) {
    const sim = battle(grid, { player: { ...stats, aggroRadius }, enemy: stationary });
    sim.tick([spawn("player", 3), spawn("enemy", 5)]);
    for (let i = 1; i < 75; i++) sim.tick();
    return sim.units[0]!.pos;
  }
  const exit = cellCenter({ col: 3, row: 17 });
  expect(run(2).x).toBeGreaterThan(exit.x);
  expect(run(1.99).x).toBe(exit.x);
  expect(run(1.99).y).toBeGreaterThan(exit.y);
});

it("башня стреляет только в пределах радиуса и выбирает ближайшего", () => {
  const sim = battle(grid);
  const tower = sim.towers.find((t) => t.side === "enemy" && t.slot.lane === "left")!;
  sim.tick([spawn("player", 4), spawn("player", 3)]);
  const inRange = () =>
    sim.units.some((u) => distanceSquared(u.pos, tower.pos) <= tower.attackRadius ** 2);
  while (!inRange() && sim.tickNumber < 300) {
    sim.tick();
    for (const u of sim.units) expect(u.hp).toBe(stats.hp);
  }
  expect(inRange()).toBe(true);
  // Свои бойцы встают друг за другом, поэтому ближайшего определяем по факту.
  const [near, far] = [...sim.units].sort(
    (a, b) => distanceSquared(a.pos, tower.pos) - distanceSquared(b.pos, tower.pos),
  );
  sim.tick();
  expect(near!.hp).toBe(stats.hp);
  expect(sim.projectiles[0]!.target.id).toBe(near!.id);
  until(sim, () => near!.hp < stats.hp);
  expect(near!.hp).toBe(stats.hp - tower.damage);
  expect(far!.hp).toBe(stats.hp);
});

it("главная башня молчит до первого полученного удара и отвечает на следующем тике", () => {
  const sim = battle(
    new ArenaGrid({
      ...grid.cfg,
      playerTowers: grid.cfg.playerTowers.filter((t) => t.kind === "king"),
    }),
  );
  const king = sim.towers.find((t) => t.side === "enemy")!;
  sim.tick([spawn("player", 4)]);
  const unit = sim.units[0]!;
  until(sim, () => king.hp < king.maxHp);
  expect(unit.hp).toBe(unit.maxHp);
  expect(king.enabled).toBe(true);
  sim.tick();
  expect(sim.projectiles[0]!.source.id).toBe(king.id);
  expect(unit.hp).toBe(unit.maxHp);
  until(sim, () => unit.hp < unit.maxHp);
  expect(unit.hp).toBe(unit.maxHp - king.damage);
});

it("разрушение освобождает клетки, включает свою главную башню и меняет цель", () => {
  const sim = battle(grid, {
    player: { ...stats, hp: towers.king.hp, damage: towers.side.hp },
    enemy: stats,
  });
  const side = sim.towers.find((t) => t.side === "enemy" && t.slot.lane === "left")!;
  const king = sim.towers.find((t) => t.side === "enemy" && t.slot.kind === "king")!;
  sim.tick([spawn("player")]);
  until(sim, () => side.hp === 0);
  expect(king.enabled).toBe(true);
  expect(king.hp).toBe(king.maxHp);
  expect(sim.towers.find((t) => t.side === "player" && t.slot.kind === "king")!.enabled).toBe(
    false,
  );
  for (const c of rectCells(side.slot.area)) {
    expect(sim.grid.isWalkable(c)).toBe(true);
    expect(grid.isWalkable(c)).toBe(false);
  }
  until(sim, () => king.hp < king.maxHp);
  until(sim, () => king.hp === 0);
  expect(sim.match.result).toBe("player");
  expect(sim.match.crowns.player).toBe(3);
  const last = sim.units[0]!.pos;
  sim.tick();
  expect(sim.units[0]!.pos).toEqual(last);
});

it("одинаковые команды воспроизводят позиции, HP и перезарядки на каждом тике", () => {
  const a = battle(grid),
    b = battle(grid);
  const commands = [
    spawn("player"),
    spawn("enemy"),
    spawn("player", 14, 20),
    spawn("player", 14, 25),
    spawn("enemy", 4, 60),
  ];
  for (let i = 0; i < 300; i++) {
    const batch = commands.filter((c) => c.tick === i);
    a.tick(batch);
    b.tick(batch);
    expect(b.units).toEqual(a.units);
    expect(b.towers).toEqual(a.towers);
  }
});

it("двое широких своих бойцов не застревают плечом к плечу у моста", () => {
  const sim = battle(grid);
  sim.tick([spawn("player", 4), spawn("player", 3)]);
  for (let i = 0; i < 80; i++) sim.tick();
  // Оба перешли реку: позади моста (y > 1), а не стоят у входа на него.
  for (const u of sim.units) expect(u.pos.y).toBeGreaterThan(1);
});
