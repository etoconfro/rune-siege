/**
 * Сетка арены и система координат. Правила описаны в docs/ARENA_GRID.md.
 *
 * Три вида координат:
 *  - GridPos  (col, row) — клетка. col 0 слева, row 0 внизу (сторона игрока).
 *  - SimPos   (x, y)     — непрерывные координаты симуляции. (0,0) — центр арены,
 *                          +x вправо, +y к противнику. 1 клетка = cellSize единиц.
 *  - WorldPos (x, y, z)  — координаты Three.js. x = sim.x, z = -sim.y, y — высота.
 * Экранные координаты переводятся в мировые только в слое отрисовки (src/render).
 *
 * Этот файл не зависит от DOM, Three.js и браузера: его можно запускать на сервере.
 */

export type Side = "player" | "enemy";
export type Lane = "left" | "right";

/** Физический тип клетки. Отвечает только за проходимость, а не за право размещения. */
export type Terrain = "ground" | "river" | "bridge" | "blocked" | "tower";

export interface GridPos {
  readonly col: number;
  readonly row: number;
}

export interface SimPos {
  readonly x: number;
  readonly y: number;
}

export interface WorldPos {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Прямоугольник из клеток: левый нижний угол + размер. */
export interface CellRect {
  readonly col: number;
  readonly row: number;
  readonly width: number;
  readonly height: number;
}

export interface TowerSlot {
  readonly id: string;
  readonly side: Side;
  readonly kind: "king" | "side";
  /** Для боковой башни — линия, которую она прикрывает. */
  readonly lane?: Lane;
  readonly area: CellRect;
}

export interface ArenaConfig {
  readonly width: number;
  readonly height: number;
  readonly cellSize: number;
  /** Ряды реки (считая от низа). */
  readonly riverRows: readonly number[];
  /** Колонки мостов через реку. */
  readonly bridgeCols: readonly number[];
  /** Сколько рядов за рекой открывается для размещения после разрушения боковой башни. */
  readonly bonusZoneDepth: number;
  /** Башни игрока (снизу). Башни противника получаются зеркалом по вертикали. */
  readonly playerTowers: readonly Omit<TowerSlot, "side">[];
}

export const DEFAULT_ARENA: ArenaConfig = {
  width: 18,
  height: 32,
  cellSize: 1,
  riverRows: [15, 16],
  bridgeCols: [3, 4, 13, 14],
  bonusZoneDepth: 4,
  playerTowers: [
    { id: "king", kind: "king", area: { col: 7, row: 1, width: 4, height: 4 } },
    { id: "left", kind: "side", lane: "left", area: { col: 2, row: 4, width: 3, height: 3 } },
    { id: "right", kind: "side", lane: "right", area: { col: 13, row: 4, width: 3, height: 3 } },
  ],
};

// ---------- Преобразования координат ----------

export function isCellInside(cell: GridPos, cfg: ArenaConfig = DEFAULT_ARENA): boolean {
  return (
    Number.isInteger(cell.col) &&
    Number.isInteger(cell.row) &&
    cell.col >= 0 &&
    cell.row >= 0 &&
    cell.col < cfg.width &&
    cell.row < cfg.height
  );
}

/** Внутри ли арены точка симуляции (граница включительно). */
export function isInsideArena(pos: SimPos, cfg: ArenaConfig = DEFAULT_ARENA): boolean {
  const halfW = (cfg.width * cfg.cellSize) / 2;
  const halfH = (cfg.height * cfg.cellSize) / 2;
  return pos.x >= -halfW && pos.x <= halfW && pos.y >= -halfH && pos.y <= halfH;
}

/** Центр клетки в координатах симуляции. При 18×32 центры лежат на .5 (например, -8.5). */
export function cellCenter(cell: GridPos, cfg: ArenaConfig = DEFAULT_ARENA): SimPos {
  return {
    x: (cell.col + 0.5 - cfg.width / 2) * cfg.cellSize,
    y: (cell.row + 0.5 - cfg.height / 2) * cfg.cellSize,
  };
}

/** Клетка, в которую попадает точка. null — если точка вне арены. */
export function simToCell(pos: SimPos, cfg: ArenaConfig = DEFAULT_ARENA): GridPos | null {
  if (!isInsideArena(pos, cfg)) return null;
  // Точка на правой/верхней границе относится к последней клетке.
  const col = Math.min(Math.floor(pos.x / cfg.cellSize + cfg.width / 2), cfg.width - 1);
  const row = Math.min(Math.floor(pos.y / cfg.cellSize + cfg.height / 2), cfg.height - 1);
  return { col, row };
}

export function simToWorld(pos: SimPos, height = 0): WorldPos {
  return { x: pos.x, y: height, z: -pos.y };
}

export function worldToSim(pos: WorldPos): SimPos {
  return { x: pos.x, y: -pos.z };
}

export function cellToWorld(cell: GridPos, cfg: ArenaConfig = DEFAULT_ARENA, height = 0): WorldPos {
  return simToWorld(cellCenter(cell, cfg), height);
}

export function worldToCell(pos: WorldPos, cfg: ArenaConfig = DEFAULT_ARENA): GridPos | null {
  return simToCell(worldToSim(pos), cfg);
}

// ---------- Прямоугольники и площади ----------

export function rectCells(rect: CellRect): GridPos[] {
  const cells: GridPos[] = [];
  for (let row = rect.row; row < rect.row + rect.height; row++) {
    for (let col = rect.col; col < rect.col + rect.width; col++) {
      cells.push({ col, row });
    }
  }
  return cells;
}

export function rectsOverlap(a: CellRect, b: CellRect): boolean {
  return (
    a.col < b.col + b.width &&
    b.col < a.col + a.width &&
    a.row < b.row + b.height &&
    b.row < a.row + a.height
  );
}

/** Площадь здания размером size×size; anchor — левая нижняя клетка. */
export function buildingFootprint(anchor: GridPos, size: number): CellRect {
  return { col: anchor.col, row: anchor.row, width: size, height: size };
}

// ---------- Арена: местность и зоны ----------

export function mirrorRow(row: number, cfg: ArenaConfig = DEFAULT_ARENA): number {
  return cfg.height - 1 - row;
}

export function allTowers(cfg: ArenaConfig = DEFAULT_ARENA): TowerSlot[] {
  const result: TowerSlot[] = [];
  for (const t of cfg.playerTowers) {
    result.push({ ...t, side: "player" });
  }
  for (const t of cfg.playerTowers) {
    const topRow = mirrorRow(t.area.row + t.area.height - 1, cfg);
    result.push({ ...t, side: "enemy", area: { ...t.area, row: topRow } });
  }
  return result;
}

export function laneOfCol(col: number, cfg: ArenaConfig = DEFAULT_ARENA): Lane {
  return col < cfg.width / 2 ? "left" : "right";
}

/** Карта местности арены. Неизменяемая; динамика (разрушенные башни) передаётся отдельно. */
export class ArenaGrid {
  readonly cfg: ArenaConfig;
  readonly towers: readonly TowerSlot[];
  private readonly terrain: Terrain[];

  constructor(cfg: ArenaConfig = DEFAULT_ARENA) {
    this.cfg = cfg;
    this.towers = allTowers(cfg);
    this.terrain = new Array<Terrain>(cfg.width * cfg.height).fill("ground");

    for (const row of cfg.riverRows) {
      for (let col = 0; col < cfg.width; col++) {
        this.set({ col, row }, cfg.bridgeCols.includes(col) ? "bridge" : "river");
      }
    }
    for (const tower of this.towers) {
      for (const cell of rectCells(tower.area)) this.set(cell, "tower");
    }
  }

  terrainAt(cell: GridPos): Terrain {
    if (!isCellInside(cell, this.cfg)) return "blocked";
    return this.terrain[cell.row * this.cfg.width + cell.col] ?? "blocked";
  }

  /** Проходима ли клетка для наземного юнита. Воздушные юниты сетку не учитывают. */
  isWalkable(cell: GridPos): boolean {
    const t = this.terrainAt(cell);
    return t === "ground" || t === "bridge";
  }

  /** Своя половина стороны (без реки). */
  isOwnHalf(cell: GridPos, side: Side): boolean {
    const riverStart = Math.min(...this.cfg.riverRows);
    const riverEnd = Math.max(...this.cfg.riverRows);
    return side === "player" ? cell.row < riverStart : cell.row > riverEnd;
  }

  /**
   * Бонусная зона: ряды сразу за рекой на линии, где разрушена боковая башня противника.
   * openedLanes — линии, на которых ЭТА сторона уже разрушила вражескую боковую башню.
   */
  isBonusZone(cell: GridPos, side: Side, openedLanes: ReadonlySet<Lane>): boolean {
    if (!openedLanes.has(laneOfCol(cell.col, this.cfg))) return false;
    const riverStart = Math.min(...this.cfg.riverRows);
    const riverEnd = Math.max(...this.cfg.riverRows);
    const depth = this.cfg.bonusZoneDepth;
    return side === "player"
      ? cell.row > riverEnd && cell.row <= riverEnd + depth
      : cell.row < riverStart && cell.row >= riverStart - depth;
  }

  /**
   * Можно ли стороне призвать юнита (наземного или воздушного) в клетку.
   * Право размещения не равно проходимости: мост проходим, но ставить на него нельзя.
   */
  canPlaceUnit(cell: GridPos, side: Side, openedLanes: ReadonlySet<Lane> = new Set()): boolean {
    if (this.terrainAt(cell) !== "ground") return false;
    return this.isOwnHalf(cell, side) || this.isBonusZone(cell, side, openedLanes);
  }

  /** Можно ли поставить здание: все клетки площади допустимы и не заняты другими зданиями. */
  canPlaceBuilding(
    anchor: GridPos,
    size: number,
    side: Side,
    occupied: readonly CellRect[] = [],
    openedLanes: ReadonlySet<Lane> = new Set(),
  ): boolean {
    const rect = buildingFootprint(anchor, size);
    if (occupied.some((o) => rectsOverlap(o, rect))) return false;
    return rectCells(rect).every((c) => this.canPlaceUnit(c, side, openedLanes));
  }

  /** Заклинание: любая точка внутри арены (свои правила допустимости, сетка не важна). */
  canCastSpell(pos: SimPos): boolean {
    return isInsideArena(pos, this.cfg);
  }

  /** Все клетки, куда сторона может призвать юнита. Нужна для подсветки зоны размещения. */
  placementCells(side: Side, openedLanes: ReadonlySet<Lane> = new Set()): GridPos[] {
    const cells: GridPos[] = [];
    for (let row = 0; row < this.cfg.height; row++) {
      for (let col = 0; col < this.cfg.width; col++) {
        if (this.canPlaceUnit({ col, row }, side, openedLanes)) cells.push({ col, row });
      }
    }
    return cells;
  }

  private set(cell: GridPos, t: Terrain): void {
    this.terrain[cell.row * this.cfg.width + cell.col] = t;
  }
}
