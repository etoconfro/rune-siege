import type { Card } from "./cards";
import {
  ArenaGrid,
  buildingFootprint,
  cellCenter,
  laneOfCol,
  rectCells,
  simToCell,
  type GridPos,
  type CellRect,
  type Side,
  type Lane,
  type SimPos,
  type TowerSlot,
  type Terrain,
} from "../shared/grid";

// Изменения местности принадлежат одному матчу. Исходная карта остаётся неизменной.
export class BattleGrid extends ArenaGrid {
  private readonly occupied = new Set<number>();
  revision = 0;
  occupy(area: CellRect, occupied: boolean) {
    for (const c of rectCells(area)) {
      const key = c.row * this.cfg.width + c.col;
      if (occupied) this.occupied.add(key);
      else this.occupied.delete(key);
    }
    this.revision++;
  }

  /** Клетки, где стоят наземные бойцы. Туда нельзя ставить карты; проходимость та же. */
  private crowd = new Set<number>();
  /** Растёт при каждом изменении занятых бойцами клеток (для подсветки). */
  crowdRevision = 0;
  setCrowd(cells: ReadonlySet<number>) {
    if (cells.size === this.crowd.size && [...cells].every((c) => this.crowd.has(c))) return;
    this.crowd = new Set(cells);
    this.crowdRevision++;
  }
  crowded(cell: GridPos) {
    return this.crowd.has(cell.row * this.cfg.width + cell.col);
  }

  override canPlaceBuilding(
    anchor: GridPos,
    size: number,
    side: Side,
    occupied: readonly CellRect[] = [],
    opened: ReadonlySet<Lane> = this.opened[side],
  ) {
    return (
      super.canPlaceBuilding(anchor, size, side, occupied, opened) &&
      !rectCells(buildingFootprint(anchor, size)).some((c) => this.crowded(c))
    );
  }

  canPlay(card: Card, pos: SimPos, side: Side) {
    if (card.type === "spell") return this.canCastSpell(pos);
    const cell = simToCell(pos, this.cfg);
    return (
      !!cell &&
      (card.type === "unit"
        ? this.canPlaceUnit(cell, side)
        : this.canPlaceBuilding(cell, card.building.size, side))
    );
  }

  private readonly cleared = new Set<number>();

  private readonly opened: Record<Side, Set<Lane>> = { player: new Set(), enemy: new Set() };

  override canPlaceUnit(
    cell: GridPos,
    side: Side,
    openedLanes: ReadonlySet<Lane> = this.opened[side],
  ): boolean {
    // Бойца можно поставить и на своих бойцов: они расступятся (см. separate в units.ts).
    // Занятость толпой мешает только зданиям.
    return super.canPlaceUnit(cell, side, openedLanes);
  }

  override placementCells(
    side: Side,
    openedLanes: ReadonlySet<Lane> = this.opened[side],
  ): GridPos[] {
    return super.placementCells(side, openedLanes);
  }

  destroy(slot: TowerSlot): void {
    this.revision++;
    if (slot.kind === "side" && slot.lane)
      this.opened[slot.side === "enemy" ? "player" : "enemy"].add(slot.lane);
    for (const cell of rectCells(slot.area)) this.cleared.add(cell.row * this.cfg.width + cell.col);
  }

  override terrainAt(cell: GridPos): Terrain {
    const terrain = super.terrainAt(cell);
    if (this.occupied.has(cell.row * this.cfg.width + cell.col)) return "blocked";
    return terrain === "tower" && this.cleared.has(cell.row * this.cfg.width + cell.col)
      ? "ground"
      : terrain;
  }

  standing(slot: TowerSlot): boolean {
    return this.terrainAt(slot.area) === "tower";
  }
}

export function distanceSquared(a: SimPos, b: SimPos): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function neighbors({ col, row }: GridPos, forward: number): GridPos[] {
  return [
    { col, row: row + forward },
    { col: col - 1, row },
    { col: col + 1, row },
    { col, row: row - forward },
  ];
}

// Фиксированный порядок соседей разрешает ничьи при поиске в ширину.
export function path(grid: ArenaGrid, start: GridPos, goal: GridPos, side: Side): GridPos[] {
  return pathTo(grid, start, (c) => c.col === goal.col && c.row === goal.row, side);
}

export function pathTo(
  grid: ArenaGrid,
  start: GridPos,
  reached: (c: GridPos) => boolean,
  side: Side,
): GridPos[] {
  const queue = [start];
  const parent = new Map<GridPos, GridPos>();
  const seen = new Set([start.row * grid.cfg.width + start.col]);
  for (const cell of queue) {
    if (reached(cell)) {
      const result = [];
      for (let p = cell; p !== start; p = parent.get(p)!) result.push(p);
      return result.reverse();
    }
    for (const next of neighbors(cell, side === "player" ? 1 : -1)) {
      const key = next.row * grid.cfg.width + next.col;
      if (seen.has(key) || !grid.isWalkable(next)) continue;
      seen.add(key);
      parent.set(next, cell);
      queue.push(next);
    }
  }
  return [];
}

export interface Route {
  target: TowerSlot | undefined;
  buildingId?: number;
  points: SimPos[];
  next: number;
}

export function route(grid: BattleGrid, pos: SimPos, side: Side, air = false): Route {
  const cfg = grid.cfg;
  const start = simToCell(pos, cfg)!;
  const direction = side === "player" ? 1 : -1;
  const enemy = side === "player" ? "enemy" : "player";
  const cells: GridPos[] = [];
  let from = start;
  if (!air && !grid.isOwnHalf(start, enemy)) {
    const lane = laneOfCol(start.col, cfg);
    const col = cfg.bridgeCols
      .filter((c) => laneOfCol(c, cfg) === lane)
      .sort((a, b) => Math.abs(a - start.col) - Math.abs(b - start.col))[0]!;
    const row = direction === 1 ? Math.max(...cfg.riverRows) + 1 : Math.min(...cfg.riverRows) - 1;
    const exit = { col, row };
    const bridgePath = grid.isWalkable(exit) ? path(grid, start, exit, side) : [];
    // Если выход перекрыт, ищем путь от текущей клетки, без прыжка через преграду.
    if (bridgePath.length) {
      from = exit;
      cells.push(...bridgePath);
    }
  }
  const origin = from === start ? pos : cellCenter(from, cfg);
  const distance = (cell: GridPos) => distanceSquared(origin, cellCenter(cell, cfg));
  const nearest = grid.towers
    .filter((t) => t.side === enemy && grid.standing(t))
    .flatMap((target) => rectCells(target.area).map((cell) => ({ target, cell })))
    .sort((a, b) => distance(a.cell) - distance(b.cell))[0];
  if (!nearest) return { target: undefined, points: [], next: 0 };
  if (air) return { target: nearest.target, points: [cellCenter(nearest.cell, cfg)], next: 0 };
  const stop = neighbors(nearest.cell, -direction)
    .filter((c) => grid.isWalkable(c))
    .sort((a, b) => distance(a) - distance(b))[0];
  const segment = stop ? path(grid, from, stop, side) : [];
  if (segment.length) cells.push(...segment);
  else if (stop && stop.col === from.col && stop.row === from.row) cells.push(stop);
  else cells.push(...approach(grid, from, nearest.target.area, side));
  return { target: nearest.target, points: cells.map((c) => cellCenter(c, cfg)), next: 0 };
}

export function approach(grid: ArenaGrid, start: GridPos, area: CellRect, side: Side) {
  const cells = rectCells(area);
  const adjacent = (c: GridPos) =>
    cells.some((t) => Math.abs(c.col - t.col) + Math.abs(c.row - t.row) === 1) &&
    grid.isWalkable(c);
  return adjacent(start) ? [start] : pathTo(grid, start, adjacent, side);
}
