import { attacks, type Attacks, type Movement } from "./cards";
import towerStats from "../data/towers.json";
import {
  cellCenter,
  rectCells,
  type SimPos,
  type Side,
  type TowerSlot,
  type ArenaConfig,
} from "../shared/grid";
import { distanceSquared } from "./navigation";

export interface Fighter {
  readonly id: number;
  readonly side: Side;
  readonly maxHp: number;
  readonly attacks: Attacks;
  readonly damage: number;
  readonly attackRadius: number;
  readonly cooldownTicks: number;
  hp: number;
  readyAt: number;
  pos: SimPos;
}

export interface Tower extends Fighter {
  readonly slot: TowerSlot;
  readonly cells: readonly SimPos[];
  enabled: boolean;
}

export function createTower(slot: TowerSlot, id: number, cfg: ArenaConfig): Tower {
  const stats = towerStats[slot.kind];
  const cells = rectCells(slot.area).map((c) => cellCenter(c, cfg));
  const first = cells[0]!,
    last = cells[cells.length - 1]!;
  return {
    id,
    slot,
    side: slot.side,
    ...stats,
    attacks: attacks(stats.attacks),
    maxHp: stats.hp,
    readyAt: 0,
    enabled: slot.kind === "side",
    cells,
    pos: { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 },
  };
}

/** Полкартки: от центра клетки здания до её края. */
export const STRUCTURE_EDGE = 0.5;

/**
 * Дальность атаки бойца считается от края до края, как в жанре: attackRadius — зазор между
 * телами. Возвращает дистанцию между центрами, на которой удар достаёт цель.
 * targetRadius — радиус бойца-цели или STRUCTURE_EDGE для зданий и башен.
 */
export function reach(attacker: { attackRadius: number; radius: number }, targetRadius: number) {
  return attacker.attackRadius + attacker.radius + targetRadius;
}

export function canHit(attacker: Pick<Fighter, "attacks">, movement: Movement) {
  return attacker.attacks === "both" || attacker.attacks === movement;
}

export function nearestEnemy<T extends Fighter & { movement: Movement }>(
  fighter: Fighter,
  units: readonly T[],
  radius: number,
): T | undefined {
  let best: T | undefined;
  let limit = radius * radius;
  for (const unit of units) {
    if (unit.hp <= 0 || unit.side === fighter.side || !canHit(fighter, unit.movement)) continue;
    const d = distanceSquared(fighter.pos, unit.pos);
    if (d > limit || (d === limit && best && unit.id > best.id)) continue;
    best = unit;
    limit = d;
  }
  return best;
}

export function attack(attacker: Fighter, target: Fighter, tick: number): void {
  if (tick < attacker.readyAt) return;
  target.hp = Math.max(0, target.hp - attacker.damage);
  attacker.readyAt = tick + attacker.cooldownTicks;
}
