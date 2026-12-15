import {
  ArenaGrid,
  cellCenter,
  laneOfCol,
  rectCells,
  simToCell,
  type GridPos,
  type Side,
  type Lane,
  type SimPos,
  type TowerSlot,
  type Terrain,
} from "../shared/grid";

// Изменения местности принадлежат одному матчу. Исходная карта остаётся неизменной.
export class BattleGrid extends ArenaGrid {
  private readonly cleared = new Set<number>();

  private readonly opened: Record<Side, Set<Lane>> = { player: new Set(), enemy: new Set() };

  override canPlaceUnit(
    cell: GridPos,
    side: Side,
    openedLanes: ReadonlySet<Lane> = this.opened[side],
  ): boolean {
    return super.canPlaceUnit(cell, side, openedLanes);
  }

  override placementCells(
    side: Side,
    openedLanes: ReadonlySet<Lane> = this.opened[side],
  ): GridPos[] {
    return super.placementCells(side, openedLanes);
  }

  destroy(slot: TowerSlot): void {
    if (slot.kind === "side" && slot.lane)
      this.opened[slot.side === "enemy" ? "player" : "enemy"].add(slot.lane);
    for (const cell of rectCells(slot.area)) this.cleared.add(cell.row * this.cfg.width + cell.col);
  }

  override terrainAt(cell: GridPos): Terrain {
    const terrain = super.terrainAt(cell);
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
  const queue = [start];
  const parent = new Map<GridPos, GridPos>();
  const seen = new Set([start.row * grid.cfg.width + start.col]);
  for (const cell of queue) {
    if (cell.col === goal.col && cell.row === goal.row) {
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
  points: SimPos[];
  next: number;
}

export function route(grid: BattleGrid, pos: SimPos, side: Side): Route {
  const cfg = grid.cfg;
  const start = simToCell(pos, cfg)!;
  const direction = side === "player" ? 1 : -1;
  const enemy = side === "player" ? "enemy" : "player";
  const cells: GridPos[] = [];
  let from = start;
  if (!grid.isOwnHalf(start, enemy)) {
    const lane = laneOfCol(start.col, cfg);
    const col = cfg.bridgeCols
      .filter((c) => laneOfCol(c, cfg) === lane)
      .sort((a, b) => Math.abs(a - start.col) - Math.abs(b - start.col))[0]!;
    const row = direction === 1 ? Math.max(...cfg.riverRows) + 1 : Math.min(...cfg.riverRows) - 1;
    from = { col, row };
    cells.push(...path(grid, start, from, side));
  }
  const origin = from === start ? pos : cellCenter(from, cfg);
  const distance = (cell: GridPos) => distanceSquared(origin, cellCenter(cell, cfg));
  const nearest = grid.towers
    .filter((t) => t.side === enemy && grid.standing(t))
    .flatMap((target) => rectCells(target.area).map((cell) => ({ target, cell })))
    .sort((a, b) => distance(a.cell) - distance(b.cell))[0];
  if (!nearest) return { target: undefined, points: [], next: 0 };
  const stop = neighbors(nearest.cell, -direction)
    .filter((c) => grid.isWalkable(c))
    .sort((a, b) => distance(a) - distance(b))[0]!;
  cells.push(...path(grid, from, stop, side));
  // После погони юнит может стоять у края конечной клетки.
  if (!cells.length) cells.push(stop);
  return { target: nearest.target, points: cells.map((c) => cellCenter(c, cfg)), next: 0 };
}
