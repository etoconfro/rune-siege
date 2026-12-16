import rules from "../data/bot.json";
import {
  cellCenter,
  simToCell,
  laneOfCol,
  type ArenaGrid,
  type GridPos,
  type Lane,
  type Side,
} from "../shared/grid";
import { SeededRandom, secondsToTicks, type GameCommand } from "../sim/core";
import { canHit } from "../sim/combat";
import { distanceSquared } from "../sim/navigation";
import type { Card } from "../sim/cards";
import type { Simulation } from "../sim/units";

interface BotState {
  readonly tick: number;
  readonly finished: boolean;
  readonly grid: Readonly<
    Pick<
      ArenaGrid,
      "cfg" | "isOwnHalf" | "canPlaceUnit" | "placementCells" | "canPlaceBuilding" | "canCastSpell"
    >
  >;
  readonly buildings: Simulation["buildings"];
  readonly units: Simulation["units"];
  readonly towers: Simulation["towers"];
  readonly mana: number;
  readonly hand: readonly Card[];
}

// У бота нет доступа к очередям карт, руке противника и методам симуляции.
export function botState(sim: Simulation, side: Side): BotState {
  const { mana, hand } = sim.players[side];
  return {
    tick: sim.tickNumber,
    finished: sim.match.result !== null,
    grid: sim.grid,
    buildings: sim.buildings,
    units: sim.units,
    towers: sim.towers,
    mana,
    hand,
  };
}

const minDelay = secondsToTicks(rules.minReactionSeconds);
const maxDelay = secondsToTicks(rules.maxReactionSeconds);

export class Bot {
  private pending?: { intent: string; at: number };
  private supportLane?: Lane;
  private readonly random: SeededRandom;
  constructor(
    readonly side: Side,
    seed: number,
  ) {
    this.random = new SeededRandom(seed);
  }

  decide(state: BotState): GameCommand[] {
    const { grid, hand, mana, tick, units, towers } = state;
    const side = this.side;
    if (state.finished) return [];
    const rune = hand.findIndex((c) => c.type === "spell" && c.cost <= mana);
    const spell = hand[rune];
    const enemies = units.filter((u) => u.side !== side);
    const cluster =
      spell?.type === "spell" &&
      enemies.find(
        (u) =>
          u.card.id === "rat-pack" ||
          enemies.filter((other) => distanceSquared(u.pos, other.pos) <= spell.spell.radius ** 2)
            .length >= rules.clusterSize,
      );
    const threat = units.find(
      (u) =>
        u.side !== side &&
        grid.isOwnHalf(simToCell(u.pos, grid.cfg)!, side) &&
        !state.buildings.some(
          (b) => b.side === side && distanceSquared(u.pos, b.pos) <= b.attackRadius ** 2,
        ) &&
        // Не тратим всю ману на угрозу, уже находящуюся под огнём.
        !units.some(
          (d) =>
            d.side === side &&
            d.card.target === "any" &&
            canHit(d, u.movement) &&
            distanceSquared(d.pos, u.pos) <= d.attackRadius ** 2,
        ),
    );
    const pick = (...ids: string[]) => {
      for (const id of ids) {
        const index = hand.findIndex((c) => c.id === id && c.cost <= mana);
        if (index >= 0) return index;
      }
      return -1;
    };
    // Проверяем цель, руку и доступность карты заново на тике ответа.
    if (this.supportLane && !hand.some((card) => card.type === "unit" && card.target === "any"))
      this.supportLane = undefined;
    let index = -1;
    if (cluster) index = rune;
    else if (threat?.card.id === "stone-golem")
      index = pick("rune-obelisk", "griffin", "crossbowman", "rat-pack", "rune-guard");
    else if (threat?.movement === "air")
      index = pick("rune-obelisk", "crossbowman", "fire-mage", "griffin");
    else if (threat?.card.id === "rat-pack")
      index = pick("fire-mage", "rune-guard", "crossbowman", "rat-pack");
    // Голем принимает выстрелы арбалетчика на себя и идёт в контратаку.
    else if (threat?.card.id === "crossbowman")
      index = pick("stone-golem", "rune-guard", "rat-pack", "crossbowman");
    else if (threat)
      index = pick("rune-obelisk", "crossbowman", "fire-mage", "rat-pack", "rune-guard", "griffin");
    else if (this.supportLane)
      index = hand.findIndex(
        (card) => card.type === "unit" && card.target === "any" && card.cost <= mana,
      );
    else if (mana >= rules.attackMana)
      index = pick("griffin", "stone-golem", "rune-guard", "crossbowman", "rat-pack");
    if (index < 0) {
      this.pending = undefined;
      return [];
    }
    const intent = cluster
      ? "spell"
      : threat
        ? // Свора — одна угроза: не сбрасываем задержку, когда «первой» становится другая крыса.
          `defend-${threat.card.id}`
        : this.supportLane
          ? "support"
          : "attack";
    if (this.pending?.intent !== intent) {
      this.pending = { intent, at: tick + minDelay + this.random.int(maxDelay - minDelay + 1) };
    }
    if (tick < this.pending.at) return [];
    this.pending = undefined;
    if (cluster && spell?.type === "spell") {
      const delay = secondsToTicks(spell.spell.delaySeconds);
      const pos = {
        x: cluster.pos.x + (cluster.pos.x - cluster.previous.x) * delay,
        y: cluster.pos.y + (cluster.pos.y - cluster.previous.y) * delay,
      };
      return [
        {
          type: "play_card",
          tick,
          side,
          handIndex: index,
          pos: grid.canCastSpell(pos) ? pos : cluster.pos,
        },
      ];
    }
    const back = side === "enemy" ? 1 : -1;
    if (!threat && this.supportLane) {
      // Выбираем поддержку только в момент хода, не расходуя случайные числа на каждом тике.
      const options = hand.flatMap((card, i) =>
        card.type === "unit" && card.target === "any" && card.cost <= mana ? [i] : [],
      );
      index = options[this.random.int(options.length)]!;
    }
    const card = hand[index]!;
    let desired: GridPos;
    if (threat) {
      const cell = simToCell(threat.pos, grid.cfg)!;
      const gap =
        card.type === "building"
          ? rules.obeliskGap
          : card.id === "crossbowman" || card.id === "fire-mage"
            ? rules.supportGap
            : 0;
      // Нижний левый угол здания у игрока на один ряд дальше от реки, чем ближняя грань.
      const offset = side === "player" && card.type === "building" ? card.building.size - 1 : 0;
      desired = { col: cell.col, row: cell.row + back * gap - offset };
    } else {
      const weakest = towers
        .filter((t) => t.side !== side && t.slot.kind === "side")
        .sort((a, b) => a.hp - b.hp)[0];
      const lane = this.supportLane ?? weakest?.slot.lane ?? "left";
      const col = grid.cfg.bridgeCols.find((c) => laneOfCol(c, grid.cfg) === lane)!;
      const bank =
        side === "enemy"
          ? Math.max(...grid.cfg.riverRows) + 1
          : Math.min(...grid.cfg.riverRows) - 1;
      let depth = 0;
      if (card.id === "stone-golem") {
        depth = rules.golemBackRows;
        this.supportLane = lane;
      } else if (this.supportLane) {
        const golem = units.find(
          (u) =>
            u.side === side &&
            u.card.id === "stone-golem" &&
            laneOfCol(simToCell(u.pos, grid.cfg)!.col, grid.cfg) === lane,
        );
        if (golem)
          depth = Math.max(
            0,
            (simToCell(golem.pos, grid.cfg)!.row - bank) * back + rules.supportGap,
          );
        this.supportLane = undefined;
      }
      desired = { col, row: bank + back * depth };
    }
    const distance = (c: GridPos) => (c.col - desired.col) ** 2 + (c.row - desired.row) ** 2;
    const allowed = (cell: GridPos) =>
      card.type === "building"
        ? grid.canPlaceBuilding(cell, card.building.size, side)
        : grid.canPlaceUnit(cell, side);
    const cell = allowed(desired)
      ? desired
      : grid
          .placementCells(side)
          .filter(allowed)
          .sort((a, b) => distance(a) - distance(b))[0];
    if (!cell) return [];
    return [{ type: "play_card", tick, side, handIndex: index, pos: cellCenter(cell, grid.cfg) }];
  }
}
