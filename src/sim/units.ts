import { BattleGrid, route, type Route } from "./navigation";
import stats from "../data/test-unit.json";
import { ArenaGrid, cellCenter, simToCell, type Side, type SimPos } from "../shared/grid";
import { TICK_RATE, type GameCommand } from "./core";

export interface Unit {
  readonly id: number;
  readonly side: Side;
  readonly speed: number; // единиц арены в секунду
  hp: number;
  pos: SimPos;
  previous: SimPos;
}

interface MovingUnit extends Unit {
  plan: Route;
}

function advance(unit: MovingUnit): void {
  unit.previous = unit.pos;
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
  private readonly active: MovingUnit[] = [];
  private currentTick = 0;
  private nextId = 1;
  readonly grid: BattleGrid;
  constructor(grid: ArenaGrid) {
    this.grid = new BattleGrid(grid.cfg);
  }

  get units(): readonly Readonly<Unit>[] {
    return this.active;
  }
  get tickNumber(): number {
    return this.currentTick;
  }

  tick(commands: readonly GameCommand[] = []): void {
    for (const command of commands) {
      // До появления колоды слот 0 призывает тестового юнита.
      if (command.tick !== this.currentTick || command.handIndex !== 0) continue;
      const { side, pos } = command;
      const cell = simToCell(pos, this.grid.cfg);
      if (!cell || !this.grid.canPlaceUnit(cell, side)) continue;
      const origin = cellCenter(cell, this.grid.cfg);
      this.active.push({
        id: this.nextId++,
        side,
        ...stats,
        pos: origin,
        previous: origin,
        plan: route(this.grid, origin, side),
      });
    }
    for (const unit of this.active) {
      if (unit.plan.target && !this.grid.standing(unit.plan.target))
        unit.plan = route(this.grid, unit.pos, unit.side);
      advance(unit);
    }
    this.currentTick++;
  }
}
