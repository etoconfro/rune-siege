import {
  flightTicks,
  canHit,
  createTower,
  nearestEnemy,
  reach,
  STRUCTURE_EDGE,
  type Fighter,
  type Tower,
} from "./combat";
import {
  BattleGrid,
  distanceSquared,
  path,
  pathTo,
  approach,
  route,
  type Route,
} from "./navigation";
import { Match } from "./match";
import { matchDeck, PlayerCards, type Card, type UnitCard, type Movement } from "./cards";
import {
  ArenaGrid,
  cellCenter,
  isCellInside,
  simToCell,
  type Side,
  type SimPos,
} from "../shared/grid";
import { construct, inRadius, structureDistance, type Building, type Spell } from "./structures";
import { secondsToTicks, SeededRandom, TICK_RATE, type GameCommand } from "./core";

export interface Unit extends Fighter {
  readonly card: UnitCard;
  readonly movement: Movement;
  readonly member: number;
  readonly speed: number;
  readonly aggroRadius: number;
  /** Радиус тела для столкновений (клеток). */
  readonly radius: number;
  previous: SimPos;
  /** Тик, до которого боец появляется: стоит, не бьёт и не становится целью (кроме заклинаний). */
  readonly deployUntil: number;
  readonly deployTicks: number;
}

interface MovingUnit extends Unit {
  plan: Route;
  revision: number;
  pursuit?: { id: number; col: number; row: number };
}

// Сохраняем путь погони, пока цель остаётся в той же клетке.
function chase(grid: BattleGrid, unit: MovingUnit, target: Unit): void {
  const goal = simToCell(target.pos, grid.cfg)!;
  const prev = unit.pursuit;
  if (!prev || prev.id !== target.id || prev.col !== goal.col || prev.row !== goal.row) {
    const start = simToCell(unit.pos, grid.cfg)!;
    const cells =
      unit.movement === "air"
        ? []
        : target.movement === "air"
          ? pathTo(
              grid,
              start,
              (c) =>
                distanceSquared(cellCenter(c, grid.cfg), target.pos) <=
                reach(unit, target.radius) ** 2,
              unit.side,
            )
          : path(grid, start, goal, unit.side);
    if (!cells.length && unit.movement === "ground" && target.movement === "air") cells.push(start);
    const points = cells.map((c) => cellCenter(c, grid.cfg));
    if (
      unit.movement === "air" ||
      (target.movement === "ground" &&
        (cells.length || (start.col === goal.col && start.row === goal.row)))
    )
      points.push(target.pos);
    unit.plan = { points, next: 0, target: undefined };
    unit.pursuit = { id: target.id, ...goal };
  }
  const plan = unit.plan;
  if (plan.points.length && (unit.movement === "air" || target.movement === "ground"))
    plan.points[plan.points.length - 1] = target.pos;
  advance(unit, grid);
}

/** Направления для бойцов в одной точке: без Math.sin, одинаково на любой машине. */
const SPREAD: readonly SimPos[] = [
  { x: 1, y: 0 },
  { x: 0.7071, y: 0.7071 },
  { x: 0, y: 1 },
  { x: -0.7071, y: 0.7071 },
  { x: -1, y: 0 },
  { x: -0.7071, y: -0.7071 },
  { x: 0, y: -1 },
  { x: 0.7071, y: -0.7071 },
];
/** Строй своры: бойцы появляются рядом, а не в одной точке. */
const FORMATION: readonly SimPos[] = [
  { x: -0.26, y: -0.26 },
  { x: 0.26, y: -0.26 },
  { x: -0.26, y: 0.26 },
  { x: 0.26, y: 0.26 },
];

/** Можно ли пройти по прямой от a до b: проверяем линию центра и обе «щеки» тела. */
function straight(grid: BattleGrid, a: SimPos, b: SimPos, radius: number): boolean {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  if (length < 1e-6) return true;
  const nx = (-dy / length) * radius * 0.8,
    ny = (dx / length) * radius * 0.8;
  const steps = Math.ceil(length / 0.25);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    for (const side of [0, 1, -1]) {
      const cell = simToCell(
        { x: a.x + dx * t + nx * side, y: a.y + dy * t + ny * side },
        grid.cfg,
      );
      if (!cell || !isCellInside(cell, grid.cfg) || !grid.isWalkable(cell)) return false;
    }
  }
  return true;
}

/**
 * Сглаживание пути: если до одной из следующих точек можно дойти по прямой, идём сразу
 * к ней. Так бойцы идут плавными диагоналями, а не «лесенкой» по центрам клеток.
 */
function smooth(grid: BattleGrid, unit: MovingUnit): void {
  if (unit.movement === "air") return;
  const plan = unit.plan;
  const last = Math.min(plan.points.length - 1, plan.next + 5);
  for (let i = last; i > plan.next; i--)
    if (straight(grid, unit.pos, plan.points[i]!, unit.radius)) {
      plan.next = i;
      return;
    }
}

function advance(unit: MovingUnit, grid?: BattleGrid): void {
  if (grid) smooth(grid, unit);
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

type Combatant = Unit | Tower | Building;

export interface Projectile {
  readonly id: number;
  readonly source: Combatant;
  readonly target: Combatant;
  readonly from: SimPos;
  readonly firedAt: number;
  readonly impactAt: number;
  readonly damage: number;
}

export type CombatEvent =
  | { type: "blast"; target: Unit; center: SimPos; pos: SimPos }
  | { type: "shot"; shot: Projectile }
  | { type: "impact"; shot: Projectile; lethal: boolean }
  | { type: "splash"; shot: Projectile; target: Combatant; lethal: boolean }
  | { type: "melee"; source: Unit; target: Combatant; lethal: boolean };

export class Simulation {
  // Отдельный счётчик не меняет ID бойцов и порядок их движения.
  private nextShotId = 1;
  private flights: Projectile[] = [];
  private readonly events: CombatEvent[] = [];
  get projectiles(): readonly Projectile[] {
    return this.flights;
  }
  /** Только события последнего тика. */
  get combatEvents(): readonly CombatEvent[] {
    return this.events;
  }

  private active: MovingUnit[] = [];
  /** Бойцы, которые уже появились: только их видят враги и башни. */
  private targets: MovingUnit[] = [];
  private placed: Building[] = [];
  private pending: Spell[] = [];
  get buildings(): readonly Readonly<Building>[] {
    return this.placed;
  }
  get spells(): readonly Spell[] {
    return this.pending;
  }
  readonly match = new Match();
  private nextId = 1;
  readonly grid: BattleGrid;
  private readonly defenses: Tower[];
  readonly players: Record<Side, PlayerCards>;
  /**
   * instantDeploy — бойцы готовы сразу, без времени появления. Только для тестов движения
   * и боя, где задержка появления не важна.
   */
  constructor(
    grid: ArenaGrid,
    seed = 36,
    private readonly options: { instantDeploy?: boolean } = {},
  ) {
    const random = new SeededRandom(seed);
    const deck = matchDeck(random);
    this.players = { player: new PlayerCards(random, deck), enemy: new PlayerCards(random, deck) };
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
    return this.match.tick;
  }

  private summon(card: UnitCard, side: Side, center: SimPos): void {
    for (let member = 0; member < card.count; member++) {
      const shift = card.count > 1 ? FORMATION[member % FORMATION.length]! : { x: 0, y: 0 };
      const spot = { x: center.x + shift.x, y: center.y + shift.y };
      const origin = this.walkable(spot) ? spot : center;
      this.active.push({
        id: this.nextId++,
        side,
        card,
        member,
        ...card.unit,
        maxHp: card.unit.hp,
        readyAt: 0,
        deployUntil: this.tickNumber + this.deployTicks(card),
        deployTicks: this.deployTicks(card),
        pos: origin,
        previous: origin,
        revision: this.grid.revision,
        plan: route(this.grid, origin, side, card.unit.movement === "air"),
      });
    }
  }

  private deployTicks(card: UnitCard) {
    return this.options.instantDeploy ? 0 : secondsToTicks(card.unit.deploySeconds);
  }

  tick(commands: readonly GameCommand[] = []): void {
    this.events.length = 0;
    if (this.match.result) return;
    for (const command of commands) {
      const { tick, side, handIndex } = command;
      let pos = command.pos;
      if (tick !== this.tickNumber) continue;
      const player = this.players[side];
      const selected = player.hand[handIndex];
      if (!selected) continue;
      // Карта встаёт всегда: если место нельзя (башня, река, чужая половина),
      // берём ближайшую разрешённую клетку.
      if (!this.grid.canPlay(selected, pos, side)) {
        const near = this.nearestPlayable(selected, pos, side);
        if (!near) continue;
        pos = near;
      }
      const card = player.play(handIndex);
      if (!card) continue;
      if (card.type === "spell") {
        this.pending.push({
          id: this.nextId++,
          side,
          pos,
          effect: card.spell,
          detonateAt: this.tickNumber + secondsToTicks(card.spell.delaySeconds),
        });
      } else {
        const cell = simToCell(pos, this.grid.cfg)!;
        if (card.type === "building")
          this.placed.push(construct(this.grid, card, this.nextId++, side, cell, this.tickNumber));
        else this.summon(card, side, cellCenter(cell, this.grid.cfg));
        this.updateCrowd();
      }
    }
    this.targets = this.active.filter((u) => !(u.deployUntil > this.tickNumber));
    for (const tower of this.defenses) if (tower.enabled) this.shoot(tower);
    // Два массива упорядочены по ID. Объединяем ходы без пересортировки.
    let i = 0;
    for (const unit of this.active) {
      while (i < this.placed.length && this.placed[i]!.id < unit.id) this.shoot(this.placed[i++]!);
      if (unit.hp > 0) this.act(unit);
      if (this.match.result) break;
    }
    if (!this.match.result) {
      while (i < this.placed.length) this.shoot(this.placed[i++]!);
      this.separate();
      this.endOfTick();
    }
    this.placed = this.placed.filter((b) => b.hp > 0);
    this.active = this.active.filter((unit) => unit.hp > 0);
    this.updateCrowd();
    if (!this.match.result) {
      this.players.player.regenerate(this.match.doubleMana);
      this.players.enemy.regenerate(this.match.doubleMana);
    }
    this.match.finishTick(this.defenses);
  }

  /** Центр ближайшей клетки, куда карту можно сыграть. Перебор по порядку — без случайностей. */
  private nearestPlayable(card: Card, pos: SimPos, side: Side): SimPos | null {
    if (card.type === "spell") return null;
    const cfg = this.grid.cfg;
    let best: SimPos | null = null;
    let bestDistance = Infinity;
    for (let row = 0; row < cfg.height; row++)
      for (let col = 0; col < cfg.width; col++) {
        const center = cellCenter({ col, row }, cfg);
        const d = distanceSquared(center, pos);
        if (d < bestDistance && this.grid.canPlay(card, center, side)) {
          bestDistance = d;
          best = center;
        }
      }
    return best;
  }

  private walkable(pos: SimPos) {
    const cell = simToCell(pos, this.grid.cfg);
    return !!cell && isCellInside(cell, this.grid.cfg) && this.grid.isWalkable(cell);
  }

  /**
   * Бойцы не стоят друг в друге: пересекающиеся круги расталкиваются. Тяжёлый боец
   * сдвигается меньше. Наземные толкают только наземных, летающие — летающих.
   * Сдвиг в непроходимую клетку (река, башня, здание) отменяется.
   */
  private separate() {
    const units = this.active;
    for (let i = 0; i < units.length; i++) {
      const a = units[i]!;
      if (a.hp <= 0) continue;
      for (let j = i + 1; j < units.length; j++) {
        const b = units[j]!;
        if (b.hp <= 0 || a.movement !== b.movement) continue;
        const min = a.radius + b.radius;
        let dx = b.pos.x - a.pos.x,
          dy = b.pos.y - a.pos.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-6) {
          const dir = SPREAD[(a.id + b.id) % SPREAD.length]!;
          dx = dir.x;
          dy = dir.y;
        } else {
          dx /= d;
          dy /= d;
        }
        // Лобовое столкновение (вдоль линии): добавляем сдвиг вбок, чтобы бойцы
        // обходили друг друга, а не толкали встречного через всю арену.
        if (Math.abs(dy) > 0.7) {
          const lateral = b.pos.x - a.pos.x;
          const side = Math.abs(lateral) > 0.05 ? Math.sign(lateral) : (a.id + b.id) % 2 ? 1 : -1;
          dx += side * 0.8 * Math.abs(dy);
          const n = Math.sqrt(dx * dx + dy * dy);
          dx /= n;
          dy /= n;
        } else if (a.side === b.side && Math.abs(dx) > 0.7) {
          // Свои плечом к плечу (например, у моста): поставленный позже (больший id)
          // уступает и встаёт позади, иначе двое широких бойцов застревают навсегда.
          const forward = a.side === "player" ? 1 : -1;
          dy -= forward * 0.8 * Math.abs(dx);
          const n = Math.sqrt(dx * dx + dy * dy);
          dx /= n;
          dy /= n;
        }
        // За тик убираем половину перекрытия: расхождение плавное, без рывков.
        const push = (min - d) * 0.5;
        const ma = a.radius * a.radius,
          mb = b.radius * b.radius;
        this.nudge(a, -dx * push * (mb / (ma + mb)), -dy * push * (mb / (ma + mb)));
        this.nudge(b, dx * push * (ma / (ma + mb)), dy * push * (ma / (ma + mb)));
      }
    }
  }

  private nudge(unit: MovingUnit, dx: number, dy: number) {
    const pos = { x: unit.pos.x + dx, y: unit.pos.y + dy };
    if (unit.movement === "air" ? simToCell(pos, this.grid.cfg) : this.walkable(pos))
      unit.pos = pos;
  }

  /** Клетки под наземными бойцами закрыты для новых карт. */
  private updateCrowd() {
    const cfg = this.grid.cfg;
    const cells = new Set<number>();
    for (const unit of this.active) {
      if (unit.hp <= 0 || unit.movement !== "ground") continue;
      const r = unit.radius * 0.7;
      for (const [ox, oy] of [
        [0, 0],
        [-r, -r],
        [r, -r],
        [-r, r],
        [r, r],
      ] as const) {
        const cell = simToCell({ x: unit.pos.x + ox, y: unit.pos.y + oy }, cfg);
        if (cell) cells.add(cell.row * cfg.width + cell.col);
      }
    }
    this.grid.setCrowd(cells);
  }

  private shoot(source: Tower | Building) {
    if (source.hp <= 0 || source.readyAt > this.tickNumber) return;
    const enemy = nearestEnemy(source, this.targets, source.attackRadius);
    if (enemy) this.attack(source, enemy);
  }

  private attack(source: Combatant, target: Combatant) {
    if (source.readyAt > this.tickNumber) return;
    source.readyAt = this.tickNumber + source.cooldownTicks;
    if (source.projectileSpeed !== undefined) {
      // Номера состояний после тика выстрела и после тика попадания.
      const firedAt = this.tickNumber + 1;
      const shot: Projectile = {
        id: this.nextShotId++,
        source,
        target,
        from: source.pos,
        damage: source.damage,
        firedAt,
        impactAt: firedAt + flightTicks(source.pos, target.pos, source.projectileSpeed),
      };
      this.flights.push(shot);
      this.events.push({ type: "shot", shot });
    } else if ("movement" in source) {
      this.damage(target, source.damage);
      this.events.push({ type: "melee", source, target, lethal: !target.hp });
    }
  }

  private damage(target: Combatant, amount: number) {
    target.hp = Math.max(0, target.hp - amount);
    if ("cells" in target) this.hitStructure(target);
  }

  private impacts(now: number) {
    // Добавляем по возрастанию ID, при удалении сохраняем порядок.
    let live = 0;
    for (const shot of this.flights) {
      if (!shot.target.hp) continue;
      if (shot.impactAt > now) {
        this.flights[live++] = shot;
        continue;
      }
      this.damage(shot.target, shot.damage);
      this.events.push({ type: "impact", shot, lethal: !shot.target.hp });
      if (shot.source.splashRadius !== undefined) this.splash(shot, shot.source.splashRadius);
      if (this.match.result) break;
    }
    this.flights.length = live;
  }

  /** Огненный шар задевает врагов рядом с целью: бойцов и здания, но не башни. */
  private splash(shot: Projectile, radius: number) {
    const { source, target } = shot;
    const hit = (other: Combatant) => {
      this.damage(other, shot.damage);
      this.events.push({ type: "splash", shot, target: other, lethal: !other.hp });
    };
    for (const unit of this.active)
      if (
        unit !== target &&
        unit.hp &&
        unit.side !== source.side &&
        canHit(source, unit.movement) &&
        inRadius(target.pos, radius, unit)
      )
        hit(unit);
    for (const b of this.placed)
      if (
        b !== target &&
        b.hp &&
        b.side !== source.side &&
        canHit(source, "ground") &&
        inRadius(target.pos, radius, b)
      )
        hit(b);
  }

  private endOfTick() {
    const now = this.tickNumber + 1;
    this.impacts(now);
    if (this.match.result) return;
    for (const b of this.placed) {
      if (b.hp <= 0) continue;
      const age = now - b.born;
      // Разность целых накопленных потерь исключает дрейф и учитывает урон в бою.
      const decay = (t: number) => Math.floor((b.maxHp * t) / b.lifetime);
      b.hp = Math.max(0, b.hp - (decay(age) - decay(age - 1)));
      if (!b.hp) this.grid.occupy(b.area, false);
    }
    const due = this.pending;
    this.pending = due.filter((s) => s.detonateAt > now);
    for (const spell of due) {
      if (spell.detonateAt !== now) continue;
      const { effect, pos, side } = spell;
      const radius = effect.radius;
      for (const tower of this.defenses) {
        if (tower.side === side || !tower.hp || !inRadius(pos, radius, tower)) continue;
        tower.hp = Math.max(0, tower.hp - Math.round(effect.damage * effect.towerMultiplier));
        this.hitStructure(tower);
        if (this.match.result) return;
      }
      for (const unit of this.active)
        if (unit.hp && unit.side !== side && inRadius(pos, radius, unit)) {
          unit.hp = Math.max(0, unit.hp - effect.damage);
          this.events.push({ type: "blast", target: unit, center: pos, pos: unit.pos });
        }
      for (const b of this.placed)
        if (b.side !== side && b.hp && inRadius(pos, radius, b)) {
          b.hp = Math.max(0, b.hp - effect.damage);
          this.hitStructure(b);
        }
    }
  }

  private hitStructure(target: Tower | Building) {
    if (!("slot" in target)) {
      if (!target.hp) this.grid.occupy(target.area, false);
      return;
    }
    target.enabled = true;
    if (target.hp) return;
    this.grid.destroy(target.slot);
    this.match.destroyed(target);
    if (target.slot.kind === "side") {
      const king = this.defenses.find((t) => t.side === target.side && t.slot.kind === "king");
      if (king) king.enabled = true;
    }
  }

  private act(unit: MovingUnit) {
    unit.previous = unit.pos;
    if (this.tickNumber < unit.deployUntil) return;
    const air = unit.movement === "air";
    const changed = unit.revision !== this.grid.revision;
    unit.revision = this.grid.revision;
    if (changed) {
      unit.pursuit = undefined;
      unit.plan = { target: undefined, points: [], next: 0 };
    }
    const enemy = unit.card.target === "any" && nearestEnemy(unit, this.targets, unit.aggroRadius);
    const range = reach(unit, STRUCTURE_EDGE) ** 2;
    if (enemy) {
      if (distanceSquared(unit.pos, enemy.pos) <= reach(unit, enemy.radius) ** 2)
        this.attack(unit, enemy);
      else chase(this.grid, unit, enemy);

      return;
    }
    if (!canHit(unit, "ground")) return;
    if (!unit.plan.target || unit.pursuit) {
      unit.pursuit = undefined;
      unit.plan = route(this.grid, unit.pos, unit.side, air);
    }
    const tower = this.defenses.find((t) => t.slot === unit.plan.target);
    let target: Tower | Building | undefined = tower;
    if (this.placed.length) {
      let best = tower ? structureDistance(unit.pos, tower) : Infinity;
      for (const b of this.placed) {
        if (b.side === unit.side || !b.hp) continue;
        const d = structureDistance(unit.pos, b);
        if (d < best) {
          target = b;
          best = d;
        }
      }
      if (target && "area" in target && unit.plan.buildingId !== target.id) {
        const start = simToCell(unit.pos, this.grid.cfg)!;
        const points = air
          ? [target.pos]
          : approach(this.grid, start, target.area, unit.side).map((c) =>
              cellCenter(c, this.grid.cfg),
            );
        unit.plan = { target: tower?.slot, buildingId: target.id, points, next: 0 };
      } else if (target === tower && unit.plan.buildingId !== undefined) {
        unit.plan = route(this.grid, unit.pos, unit.side, air);
      }
    }
    if (!target) return;
    if (structureDistance(unit.pos, target) > range) {
      // Соседи могли оттолкнуть бойца от цели после конца пути: подходим снова.
      if (unit.plan.next >= unit.plan.points.length) {
        let near = target.cells[0]!;
        for (const c of target.cells)
          if (distanceSquared(unit.pos, c) < distanceSquared(unit.pos, near)) near = c;
        unit.plan.points.push(near);
      }
      advance(unit, this.grid);
      return;
    }
    this.attack(unit, target);
  }
}
