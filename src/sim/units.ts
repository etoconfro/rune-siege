import { attack, createTower, nearestEnemy, type Fighter, type Tower } from "./combat";
import { BattleGrid, distanceSquared, path, route, type Route } from "./navigation";
import { cards, PlayerCards, type Card } from "./cards";
import { ArenaGrid, cellCenter, simToCell, type Side, type SimPos } from "../shared/grid";
import { SeededRandom, TICK_RATE, type GameCommand } from "./core";

export interface Unit extends Fighter {
  readonly card: Card;
  readonly member: number;
  readonly speed: number;
  readonly aggroRadius: number;
  previous: SimPos;
}

interface MovingUnit extends Unit {
  plan: Route;
  pursuit?: { id: number; col: number; row: number };
}

// Сохраняем путь погони, пока цель остаётся в той же клетке.
function chase(grid: BattleGrid, unit: MovingUnit, target: Unit): void {
  const goal = simToCell(target.pos, grid.cfg)!;
  const prev = unit.pursuit;
  if (!prev || prev.id !== target.id || prev.col !== goal.col || prev.row !== goal.row) {
    const start = simToCell(unit.pos, grid.cfg)!;
    const points = path(grid, start, goal, unit.side).map((cell) => cellCenter(cell, grid.cfg));
    points.push(target.pos);
    unit.plan = { points, next: 0, target: undefined };
    unit.pursuit = { id: target.id, ...goal };
  }
  const plan = unit.plan;
  plan.points[plan.points.length - 1] = target.pos;
  advance(unit);
}

function advance(unit: MovingUnit): void {
  let remaining = unit.speed / TICK_RATE;
  while (remaining > 0 && unit.plan.next < unit.plan.points.length) {
    const goal = unit.plan.points[unit.plan.next]!;
    const dx = goal.x - unit.pos.x;
    const dy = goal.y - unit.pos.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance > remaining) {
      unit.pos = {
        x: unit.pos.x + (dx * remaining) / distance,
        y: unit.pos.y + (dy * remaining) / distance,
      };
      return;
    }
    unit.pos = goal;
    remaining -= distance;
    unit.plan.next++;
  }
}

export class Simulation {
  private active: MovingUnit[] = [];
  private currentTick = 0;
  private nextId = 1;
  readonly grid: BattleGrid;
  private readonly defenses: Tower[];
  readonly players: Record<Side, PlayerCards>;
  constructor(grid: ArenaGrid, seed = 36) {
    const random = new SeededRandom(seed);
    this.players = { player: new PlayerCards(random), enemy: new PlayerCards(random) };
    this.grid = new BattleGrid(grid.cfg);
    this.defenses = this.grid.towers.map((slot) => createTower(slot, this.nextId++, grid.cfg));
  }

  get towers(): readonly Readonly<Tower>[] {
    return this.defenses;
  }

  get units(): readonly Readonly<Unit>[] {
    return this.active;
  }
  get tickNumber(): number {
    return this.currentTick;
  }

  // Только для ручной проверки противника на технической странице.
  spawnDebugGuard(pos: SimPos): void {
    const cell = simToCell(pos, this.grid.cfg);
    if (cell && this.grid.canPlaceUnit(cell, "enemy"))
      this.summon(
        cards.find((card) => card.id === "rune-guard")!,
        "enemy",
        cellCenter(cell, this.grid.cfg),
      );
  }

  private summon(card: Card, side: Side, origin: SimPos): void {
    for (let member = 0; member < card.count; member++) {
      this.active.push({
        id: this.nextId++,
        side,
        card,
        member,
        ...card.unit,
        maxHp: card.unit.hp,
        readyAt: 0,
        pos: origin,
        previous: origin,
        plan: route(this.grid, origin, side),
      });
    }
  }

  tick(commands: readonly GameCommand[] = []): void {
    for (const { tick, side, pos, handIndex } of commands) {
      if (tick !== this.currentTick) continue;
      const cell = simToCell(pos, this.grid.cfg);
      if (!cell || !this.grid.canPlaceUnit(cell, side)) continue;
      const card = this.players[side].play(handIndex);
      if (card) this.summon(card, side, cellCenter(cell, this.grid.cfg));
    }
    // Башни получили первые ID. Урон применяется сразу, погибшие пропускают ход.
    for (const tower of this.defenses) {
      if (tower.hp === 0 || !tower.enabled || tower.readyAt > this.currentTick) continue;
      const enemy = nearestEnemy(tower, this.active, tower.attackRadius);
      if (enemy) attack(tower, enemy, this.currentTick);
    }
    for (const unit of this.active) if (unit.hp > 0) this.act(unit);
    this.active = this.active.filter((unit) => unit.hp > 0);
    this.currentTick++;
    this.players.player.regenerate(this.currentTick);
    this.players.enemy.regenerate(this.currentTick);
  }

  private act(unit: MovingUnit): void {
    unit.previous = unit.pos;
    const enemy = unit.card.target === "any" && nearestEnemy(unit, this.active, unit.aggroRadius);
    const range = unit.attackRadius ** 2;
    if (enemy) {
      if (distanceSquared(unit.pos, enemy.pos) <= range) attack(unit, enemy, this.currentTick);
      else chase(this.grid, unit, enemy);
      return;
    }
    if (unit.pursuit || (unit.plan.target && !this.grid.standing(unit.plan.target))) {
      unit.pursuit = undefined;
      unit.plan = route(this.grid, unit.pos, unit.side);
    }
    const tower = this.defenses.find((t) => t.slot === unit.plan.target);
    if (!tower) return;
    if (!tower.cells.some((cell) => distanceSquared(unit.pos, cell) <= range)) {
      advance(unit);
      return;
    }
    if (unit.readyAt > this.currentTick) return;
    attack(unit, tower, this.currentTick);
    tower.enabled = true;
    if (tower.hp === 0) {
      this.grid.destroy(tower.slot);
      if (tower.slot.kind === "side") {
        const king = this.defenses.find((t) => t.side === tower.side && t.slot.kind === "king");
        if (king) king.enabled = true;
      }
    }
  }
}
