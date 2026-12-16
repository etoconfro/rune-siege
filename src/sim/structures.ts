import {
  buildingFootprint,
  cellCenter,
  rectCells,
  type CellRect,
  type GridPos,
  type Side,
  type SimPos,
} from "../shared/grid";
import type { BuildingCard, SpellCard } from "./cards";
import type { Fighter } from "./combat";
import { secondsToTicks } from "./core";
import { distanceSquared, type BattleGrid } from "./navigation";

export interface Building extends Fighter {
  readonly area: CellRect;
  readonly cells: readonly SimPos[];
  readonly born: number;
  readonly lifetime: number;
}

export interface Spell {
  readonly id: number;
  readonly side: Side;
  readonly pos: SimPos;
  readonly detonateAt: number;
  readonly effect: SpellCard["spell"];
}

export function construct(
  grid: BattleGrid,
  card: BuildingCard,
  id: number,
  side: Side,
  anchor: GridPos,
  born: number,
): Building {
  const stats = card.building;
  const area = buildingFootprint(anchor, stats.size);
  const cells = rectCells(area).map((c) => cellCenter(c, grid.cfg));
  const first = cells[0]!,
    last = cells[cells.length - 1]!;
  grid.occupy(area, true);
  return {
    ...stats,
    id,
    side,
    area,
    cells,
    born,
    lifetime: secondsToTicks(stats.lifetimeSeconds),
    maxHp: stats.hp,
    readyAt: 0,
    pos: { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 },
  };
}

export function structureDistance(pos: SimPos, target: { cells: readonly SimPos[] }) {
  let best = Infinity;
  for (const cell of target.cells) best = Math.min(best, distanceSquared(pos, cell));
  return best;
}

/** Одна граница для подсветки и взрыва. У постройки достаточно одной клетки. */
export function inRadius(
  center: SimPos,
  radius: number,
  target: { pos: SimPos } | { cells: readonly SimPos[] },
) {
  const squared =
    "cells" in target ? structureDistance(center, target) : distanceSquared(center, target.pos);
  return squared <= radius * radius;
}
