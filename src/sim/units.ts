import stats from "../data/test-unit.json";
import {
  ArenaGrid,
  cellCenter,
  laneOfCol,
  rectCells,
  simToCell,
  type GridPos,
  type Side,
  type SimPos,
} from "../shared/grid";
import { TICK_RATE, type GameCommand } from "./core";

export interface Unit {
  readonly id: number;
  readonly side: Side;
  readonly speed: number; // единиц арены в секунду
  hp: number;
  pos: SimPos;
  previous: SimPos;
}

// Поиск в ширину только при размещении. Порядок соседей фиксирует выбор при равных путях.
function path(grid: ArenaGrid, start: GridPos, goal: GridPos, side: Side): GridPos[] {
  const queue = [start];
  const parent = new Map<GridPos, GridPos>();
  const seen = new Set([start.row * grid.cfg.width + start.col]);
  const forward = side === "player" ? 1 : -1;
  for (const cell of queue) {
    if (cell.col === goal.col && cell.row === goal.row) {
      const result = [];
      for (let p = cell; p !== start; p = parent.get(p)!) result.push(p);
      return result.reverse();
    }
    const { col, row } = cell;
    for (const next of [
      { col, row: row + forward },
      { col: col - 1, row },
      { col: col + 1, row },
      { col, row: row - forward },
    ]) {
      const key = next.row * grid.cfg.width + next.col;
      if (seen.has(key) || !grid.isOwnHalf(next, side) || !grid.isWalkable(next)) continue;
      seen.add(key);
      parent.set(next, cell);
      queue.push(next);
    }
  }
  throw new Error("Нет пути по берегу");
}

function route(grid: ArenaGrid, start: GridPos, side: Side): SimPos[] {
  const cfg = grid.cfg;
  const lane = laneOfCol(start.col, cfg);
  const col = cfg.bridgeCols
    .filter((c) => laneOfCol(c, cfg) === lane)
    .sort((a, b) => Math.abs(a - start.col) - Math.abs(b - start.col))[0]!;
  const direction = side === "player" ? 1 : -1;
  const rows = [...cfg.riverRows].sort((a, b) => direction * (a - b));
  const entrance = { col, row: rows[0]! - direction };
  const exit = { col, row: rows[rows.length - 1]! + direction };
  const enemy = side === "player" ? "enemy" : "player";
  // Расстояние до ближайшей клетки башни с противоположного берега.
  const distance = (cell: GridPos) => (cell.col - col) ** 2 + (cell.row - exit.row) ** 2;
  const target = grid.towers
    .filter((t) => t.side === enemy)
    .flatMap((t) => rectCells(t.area))
    .sort((a, b) => distance(a) - distance(b))[0]!;
  const stop = { col: target.col, row: target.row - direction };
  return [
    ...path(grid, start, entrance, side),
    ...rows.map((row) => ({ col, row })),
    exit,
    ...path(grid, exit, stop, enemy),
  ].map((cell) => cellCenter(cell, cfg));
}

interface MovingUnit extends Unit {
  route: SimPos[];
  next: number;
}

function advance(unit: MovingUnit): void {
  unit.previous = unit.pos;
  let remaining = unit.speed / TICK_RATE;
  while (remaining > 0 && unit.next < unit.route.length) {
    const goal = unit.route[unit.next]!;
    const dx = goal.x - unit.pos.x;
    const dy = goal.y - unit.pos.y;
    const distance = Math.hypot(dx, dy);
    if (distance > remaining) {
      unit.pos = {
        x: unit.pos.x + (dx * remaining) / distance,
        y: unit.pos.y + (dy * remaining) / distance,
      };
      return;
    }
    unit.pos = goal;
    remaining -= distance;
    unit.next++;
  }
}

export class Simulation {
  private readonly active: MovingUnit[] = [];
  private currentTick = 0;
  constructor(private readonly grid: ArenaGrid) {}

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
        id: this.active.length + 1,
        side,
        ...stats,
        pos: origin,
        previous: origin,
        route: route(this.grid, cell, side),
        next: 0,
      });
    }
    for (const unit of this.active) advance(unit);
    this.currentTick++;
  }
}
