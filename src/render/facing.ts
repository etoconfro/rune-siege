import { simToWorld, type SimPos } from "../shared/grid";
import type { Unit } from "../sim/units";
import { nearestEnemy, reach, STRUCTURE_EDGE, type Tower } from "../sim/combat";
import { structureDistance, type Building } from "../sim/structures";

// В состоянии нет ID жертвы. Перед ударом запоминаем направление на доступную цель.
export function targetPosition(
  unit: Readonly<Unit>,
  units: readonly Unit[],
  towers: readonly Tower[],
  buildings: readonly Building[],
) {
  if (unit.card.target === "any") {
    const enemy = nearestEnemy(unit, units, Math.min(unit.aggroRadius, reach(unit, 0.5)));
    if (enemy) return enemy.pos;
  }
  let best = Infinity;
  let pos: SimPos | undefined;
  for (const structure of [...towers, ...buildings]) {
    if (!structure.hp || structure.side === unit.side) continue;
    const d = structureDistance(unit.pos, structure);
    if (d <= reach(unit, STRUCTURE_EDGE) ** 2 && d < best) {
      pos = structure.pos;
      best = d;
    }
  }
  return pos;
}

export function facing(from: SimPos, to: SimPos, previous: number) {
  const a = simToWorld(from),
    b = simToWorld(to);
  return a.x === b.x && a.z === b.z ? previous : Math.atan2(b.x - a.x, b.z - a.z);
}
