import type { SimPos } from "../shared/grid";
import { canHit, reach, type Tower } from "../sim/combat";
import { distanceSquared } from "../sim/navigation";
import type { Building } from "../sim/structures";
import type { Unit } from "../sim/units";
import { targetPosition } from "./facing";

export interface Aim {
  pos: SimPos;
  height: number;
  victim?: number;
  lethal?: boolean;
}

/**
 * В симуляции нет журнала попаданий. Сохраняем ссылки до тика (включая будущих
 * погибших), а после смотрим, кто действительно ударил и кто потерял HP.
 * При нескольких целях это оценка, пригодная только для показа.
 */
export class Contacts {
  readonly damaged = new Set<number>();
  readonly hits = new Map<number, Aim>();
  private readonly health = new Map<number, number>();
  private readonly ready: (Tower | Building | Unit)[] = [];
  private units: readonly Unit[] = [];
  private readonly structures = new Map<number, SimPos>();

  before(
    units: readonly Unit[],
    towers: readonly Tower[],
    buildings: readonly Building[],
    tick: number,
  ) {
    this.collect();
    this.units = units.filter((u) => u.deployUntil <= tick);

    for (const u of this.units) this.health.set(u.id, u.hp);
    for (const group of [towers, buildings, this.units]) {
      for (const source of group) {
        if (!source.hp || source.readyAt > tick) continue;
        this.ready.push(source);
        if ("movement" in source) {
          const pos = targetPosition(source, [], towers, buildings);
          if (pos) this.structures.set(source.id, pos);
        }
      }
    }
    this.tick = tick;
  }

  endFrame() {
    this.hits.clear();
    this.damaged.clear();
  }

  private tick = 0;
  collect() {
    if (this.ready.length) {
      this.ready.sort((a, b) => a.id - b.id);
      for (const source of this.ready) {
        if (source.readyAt <= this.tick) continue;
        const attacker = "movement" in source ? source : undefined;
        let best: Unit | undefined;
        let nearest = Infinity;
        if (attacker?.card.target !== "buildings") {
          for (const u of this.units) {
            if (
              u.side === source.side ||
              !canHit(source, u.movement) ||
              this.health.get(u.id)! <= u.hp
            )
              continue;
            const d = distanceSquared(source.pos, u.pos);
            // Сдвиг при расталкивании в конце тика может слегка раздвинуть пару.
            const range = attacker ? reach(attacker, u.radius) : source.attackRadius;
            if (d < nearest && d <= (range + 0.25) ** 2) {
              nearest = d;
              best = u;
            }
          }
        }
        if (best) {
          const remaining = this.health.get(best.id)! - source.damage;
          this.health.set(best.id, remaining);
          this.damaged.add(best.id);
          this.hits.set(source.id, {
            pos: best.pos,
            height: best.movement === "air" ? 2.9 : best.card.count > 1 ? 0.45 : 1.1,
            victim: best.id,
            lethal: remaining <= 0,
          });
        } else if (attacker) {
          const pos = this.structures.get(attacker.id);
          if (pos) this.hits.set(source.id, { pos, height: 2 });
        }
      }
    }
    this.ready.length = 0;
    this.health.clear();
    this.structures.clear();
  }
}
