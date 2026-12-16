import { inRadius } from "./structures";
import { expect, it } from "vitest";
import { ArenaGrid, cellCenter, simToCell, type Side } from "../shared/grid";
import { Simulation } from "./units";
import { cards } from "./cards";
import { TICK_RATE, secondsToTicks, type GameCommand } from "./core";

const battle = () => new Simulation(new ArenaGrid(), undefined, { instantDeploy: true });
function play(
  sim: Simulation,
  id: string,
  col: number,
  row: number,
  side: Side = "player",
  handIndex = 0,
): GameCommand {
  sim.players[side].hand[handIndex] = cards.find((c) => c.id === id)!;
  return {
    type: "play_card",
    tick: sim.tickNumber,
    side,
    handIndex,
    pos: cellCenter({ col, row }),
  };
}
function advance(sim: Simulation, ticks: number) {
  for (let i = 0; i < ticks; i++) sim.tick();
}

it("грифон призывается только на своей земле и пересекает реку вдали от мостов", () => {
  const sim = battle();
  // С реки грифон встаёт на ближайшую свою клетку.
  sim.tick([play(sim, "griffin", 8, 16)]);
  const flyer = sim.units[0]!;
  expect(simToCell(flyer.pos)).toEqual({ col: 8, row: 14 });
  const terrain = [];
  for (let i = 0; i < 80; i++) {
    terrain.push(sim.grid.terrainAt(simToCell(flyer.pos)!));
    sim.tick();
  }
  expect(terrain).toContain("river");
  expect(terrain).not.toContain("bridge");
  expect(simToCell(flyer.pos)!.row).toBeGreaterThan(16);
});

it.each(["rune-guard", "rat-pack", "stone-golem", "crossbowman", "griffin"])(
  "%s соблюдает тип атаки против грифона",
  (id) => {
    const sim = battle();
    sim.tick([play(sim, id, 3, 14), play(sim, "griffin", 3, 17, "enemy")]);
    const flyer = sim.units.at(-1)!;
    advance(sim, 15);
    if (id === "griffin" || id === "crossbowman") expect(flyer.hp).toBeLessThan(flyer.maxHp);
    else expect(flyer.hp).toBe(flyer.maxHp);
    if (id === "rune-guard") expect(sim.units[0]!.hp).toBeLessThan(sim.units[0]!.maxHp);
  },
);

it.each([
  [1, 3],
  [3, 14],
  [17, 8],
  [8, 20],
])("обелиск с недопустимого места (%i, %i) встаёт рядом на свою землю", (col, row) => {
  const sim = battle();
  sim.tick([play(sim, "rune-obelisk", col, row)]);
  expect(sim.buildings).toHaveLength(1);
  const fresh = new ArenaGrid();
  for (const pos of sim.buildings[0]!.cells) {
    const cell = simToCell(pos)!;
    expect(cell.row).toBeLessThan(15);
    expect(fresh.terrainAt(cell)).toBe("ground");
  }
});

it("обелиск поверх другого встаёт рядом, не пересекаясь", () => {
  const sim = battle();
  sim.tick([play(sim, "rune-obelisk", 3, 10)]);
  sim.players.player.mana = 5;
  sim.tick([play(sim, "rune-obelisk", 4, 11)]);
  expect(sim.buildings).toHaveLength(2);
  const [a, b] = sim.buildings.map((x) => x.cells.map((p) => `${p.x},${p.y}`));
  expect(a!.filter((c) => b!.includes(c))).toEqual([]);
});

it("обелиск занимает четыре клетки и исчезает ровно через 30 с", () => {
  const sim = battle();
  sim.tick([play(sim, "rune-obelisk", 3, 10)]);
  const b = sim.buildings[0]!;
  expect(b.cells).toHaveLength(4);
  for (const pos of b.cells) expect(sim.grid.isWalkable(simToCell(pos)!)).toBe(false);
  advance(sim, 299);
  expect(b.hp).toBe(b.maxHp / 2);
  advance(sim, 299);
  expect(b.hp).toBeGreaterThan(0);
  sim.tick();
  expect(sim.buildings).toHaveLength(0);
  expect(sim.grid.canPlaceBuilding({ col: 3, row: 10 }, 2, "player")).toBe(true);
  expect(sim.match.crowns.enemy).toBe(0);
});

it("наземный боец перестраивает маршрут в обход нового союзного здания", () => {
  const sim = battle();
  sim.tick([play(sim, "rune-guard", 3, 8)]);
  sim.players.player.mana = 5;
  sim.tick([play(sim, "rune-obelisk", 3, 10)]);
  for (let i = 0; i < 260; i++) {
    expect(sim.grid.isWalkable(simToCell(sim.units[0]!.pos)!)).toBe(true);
    sim.tick();
  }
  expect(simToCell(sim.units[0]!.pos)!.row).toBeGreaterThan(16);
});

it.each(["stone-golem", "rune-guard", "griffin"])(
  "%s отвлекается на ближний обелиск, получает ответный урон",
  (id) => {
    const sim = battle();
    sim.players.player.mana = 10;
    sim.tick([play(sim, id, 3, 14)]);
    advance(sim, 5);
    sim.tick([play(sim, "rune-obelisk", 3, 18, "enemy")]);
    const unit = sim.units[0]!;
    const b = sim.buildings[0]!;
    for (let i = 0; i < 100 && !unit.readyAt; i++) sim.tick();
    expect(unit.readyAt).toBeGreaterThan(0);
    const shot = sim.projectiles.find((p) => p.source.id === unit.id);
    if (shot) advance(sim, shot.impactAt - sim.tickNumber);
    expect(b.hp).toBeLessThanOrEqual(b.maxHp - unit.damage);
    expect(unit.hp).toBeLessThan(unit.maxHp);
    expect(sim.towers.every((t) => t.hp === t.maxHp)).toBe(true);
  },
);

it("руна сохраняет точку на реке и через 20 тиков поражает врагов обоих типов в радиусе", () => {
  const sim = battle();
  sim.players.enemy.mana = 10;
  sim.players.player.mana = 10;
  const pos = { x: 0.15, y: 0.3 };
  const rune = { ...play(sim, "fire-rune", 8, 16), pos };
  const commands = [
    rune,
    play(sim, "rune-guard", 8, 14, "player", 1),
    play(sim, "griffin", 8, 17, "enemy"),
    play(sim, "rune-guard", 9, 17, "enemy", 1),
    play(sim, "rune-guard", 14, 17, "enemy", 2),
  ];
  for (const { side, handIndex } of commands.slice(1)) {
    const c = sim.players[side].hand[handIndex]!;
    if (c.type === "unit")
      sim.players[side].hand[handIndex] = { ...c, unit: { ...c.unit, speed: 0, damage: 0 } };
  }
  sim.tick(commands);
  const spell = sim.spells[0]!;
  expect(spell.pos).toEqual(pos);
  expect(spell.effect.radius).toBe(2.5);
  advance(sim, secondsToTicks(1) - 2);
  expect(sim.units.every((u) => u.hp === u.maxHp)).toBe(true);
  sim.tick();
  expect(sim.spells).toHaveLength(0);
  expect(sim.units.map((u) => u.maxHp - u.hp)).toEqual([
    0,
    spell.effect.damage,
    spell.effect.damage,
    0,
  ]);
});

it("руна наносит полный урон обелиску и 35% башне один раз независимо от числа клеток", () => {
  const sim = battle();
  sim.tick([play(sim, "fire-rune", 3, 25), play(sim, "rune-obelisk", 3, 23, "enemy")]);
  const b = sim.buildings[0]!,
    tower = sim.towers.find((t) => t.side === "enemy" && t.slot.lane === "left")!;
  const { damage } = sim.spells[0]!.effect;
  advance(sim, 18);
  expect(tower.hp).toBe(tower.maxHp);
  sim.tick();
  expect(tower.maxHp - tower.hp).toBeCloseTo(damage * 0.35);
  expect(b.hp).toBe(b.maxHp - Math.floor(b.maxHp / 30) - damage);
  advance(sim, 10);
  expect(tower.maxHp - tower.hp).toBeCloseTo(damage * 0.35);
});

it("боковая башня обстреливает грифона", () => {
  const sim = battle();
  sim.tick([play(sim, "griffin", 3, 14)]);
  const flyer = sim.units[0]!;
  advance(sim, secondsToTicks(8));
  expect(flyer.hp).toBeLessThan(flyer.maxHp);
});

it.each(["griffin", "rune-obelisk"])("%s защищает боковую башню от одиночного голема", (id) => {
  const sim = battle();
  sim.tick([play(sim, "stone-golem", 3, 14), play(sim, id, 3, 20, "enemy")]);
  advance(sim, secondsToTicks(30));
  expect(sim.units.some((u) => u.card.id === "stone-golem")).toBe(false);
  const tower = sim.towers.find((t) => t.side === "enemy" && t.slot.lane === "left")!;
  expect(tower.hp).toBeGreaterThan(0);
});

it("болт догоняет движущуюся цель и отнимает здоровье только в тик прилёта", () => {
  const sim = battle();
  sim.tick([play(sim, "crossbowman", 3, 14), play(sim, "rune-guard", 3, 17, "enemy")]);
  const shot = sim.projectiles[0]!;
  const victim = sim.units[1]!;
  expect(shot.firedAt).toBe(sim.tickNumber);
  expect(shot.impactAt - shot.firedAt).toBe(
    Math.ceil((3 * TICK_RATE) / shot.source.projectileSpeed!),
  );
  expect(victim.hp).toBe(victim.maxHp);
  const start = victim.pos;
  advance(sim, shot.impactAt - sim.tickNumber - 1);
  expect(victim.hp).toBe(victim.maxHp);
  sim.tick();
  expect(victim.pos).not.toEqual(start);
  expect(victim.hp).toBe(victim.maxHp - shot.damage);
  expect(sim.combatEvents).toEqual([{ type: "impact", shot, lethal: false }]);
  expect(sim.projectiles).toHaveLength(0);
});

it.each([1, 650])("одновременные попадания идут по ID, лишний болт пропадает (HP %i)", (hp) => {
  const sim = battle();
  sim.players.player.mana = 10;
  sim.players.enemy.mana = 10;
  const enemy = play(sim, "rune-guard", 3, 17, "enemy");
  const card = sim.players.enemy.hand[0]!;
  if (card.type !== "unit") throw Error("Нет стража");
  sim.players.enemy.hand[0] = { ...card, unit: { ...card.unit, hp } };
  sim.tick([
    play(sim, "crossbowman", 2, 14),
    play(sim, "crossbowman", 4, 14, "player", 1),
    enemy,
    play(sim, "rune-guard", 8, 17, "enemy", 1),
  ]);
  const [a, b] = sim.projectiles;
  expect(a!.target).toBe(b!.target);
  expect(a!.id).toBeLessThan(b!.id);
  expect(a!.impactAt).toBe(b!.impactAt);
  advance(sim, a!.impactAt - sim.tickNumber);
  const ids = sim.combatEvents.filter((e) => e.type === "impact").map((e) => e.shot.id);
  expect(ids).toEqual(hp === 1 ? [a!.id] : [a!.id, b!.id]);
  expect(a!.target.hp).toBe(Math.max(0, hp - a!.damage - b!.damage));
  const other = sim.units.at(-1)!;
  expect(other.hp).toBe(other.maxHp);
});

it("смерть цели до прилёта отменяет попадание без переноса на следующего врага", () => {
  const sim = battle();
  sim.players.player.mana = 10;
  sim.players.enemy.mana = 10;
  const enemy = play(sim, "rune-guard", 3, 17, "enemy");
  const card = sim.players.enemy.hand[0]!;
  if (card.type !== "unit") throw Error("Нет стража");
  sim.players.enemy.hand[0] = { ...card, unit: { ...card.unit, hp: 1 } };
  sim.tick([
    play(sim, "crossbowman", 3, 14),
    play(sim, "crossbowman", 7, 14, "player", 1),
    enemy,
    play(sim, "rune-guard", 13, 17, "enemy", 1),
  ]);
  const [first, late] = sim.projectiles;
  expect(first!.impactAt).toBeLessThan(late!.impactAt);
  advance(sim, first!.impactAt - sim.tickNumber);
  expect(late!.target.hp).toBe(0);
  advance(sim, late!.impactAt - sim.tickNumber);
  expect(sim.combatEvents.some((e) => e.type === "impact")).toBe(false);
  expect(sim.projectiles).toHaveLength(0);
  expect(sim.units.at(-1)!.hp).toBe(sim.units.at(-1)!.maxHp);
});

it("граница прицела включена в зону огненной руны", () => {
  const sim = battle();
  const cast = play(sim, "fire-rune", 8, 16);
  const enemy = play(sim, "rune-guard", 8, 19, "enemy");
  const card = sim.players.enemy.hand[0]!;
  if (card.type === "unit")
    sim.players.enemy.hand[0] = { ...card, unit: { ...card.unit, speed: 0 } };
  sim.tick([cast, enemy]);
  const { pos, effect } = sim.spells[0]!;
  const unit = sim.units[0]!;
  Object.assign(unit, { pos: { x: pos.x, y: pos.y + effect.radius } });
  expect(inRadius(pos, effect.radius, unit)).toBe(true);
  expect(inRadius(pos, effect.radius, { pos: { x: pos.x, y: unit.pos.y + 0.001 } })).toBe(false);
  advance(sim, secondsToTicks(effect.delaySeconds) - 1);
  expect(unit.hp).toBe(unit.maxHp - effect.damage);
});
