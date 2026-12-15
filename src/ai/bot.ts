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
import { distanceSquared } from "../sim/navigation";
import type { Card } from "../sim/cards";
import type { Simulation } from "../sim/units";

interface BotState {
  readonly tick: number;
  readonly finished: boolean;
  readonly grid: Readonly<Pick<ArenaGrid, "cfg" | "isOwnHalf" | "canPlaceUnit" | "placementCells">>;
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
    const threat = units.find(
      (u) =>
        u.side !== side &&
        grid.isOwnHalf(simToCell(u.pos, grid.cfg)!, side) &&
        // Не тратим всю ману на угрозу, уже находящуюся под огнём.
        !units.some(
          (d) =>
            d.side === side &&
            d.card.target === "any" &&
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
    let index = -1;
    if (threat?.card.id === "rat-pack") index = pick("rune-guard", "crossbowman", "rat-pack");
    // Голем принимает выстрелы арбалетчика на себя и идёт в контратаку.
    else if (threat?.card.id === "crossbowman")
      index = pick("stone-golem", "rune-guard", "rat-pack", "crossbowman");
    else if (threat) index = pick("crossbowman", "rat-pack", "rune-guard");
    else if (this.supportLane)
      index = hand.findIndex((card) => card.target === "any" && card.cost <= mana);
    else if (mana >= rules.attackMana)
      index = pick("stone-golem", "rune-guard", "crossbowman", "rat-pack");
    if (index < 0) {
      this.pending = undefined;
      return [];
    }
    const intent = threat ? `defend-${threat.id}` : this.supportLane ? "support" : "attack";
    if (this.pending?.intent !== intent) {
      this.pending = { intent, at: tick + minDelay + this.random.int(maxDelay - minDelay + 1) };
    }
    if (tick < this.pending.at) return [];
    this.pending = undefined;
    const back = side === "enemy" ? 1 : -1;
    if (!threat && this.supportLane) {
      // Выбираем поддержку только в момент хода, не расходуя случайные числа на каждом тике.
      const options = hand.flatMap((card, i) =>
        card.target === "any" && card.cost <= mana ? [i] : [],
      );
      index = options[this.random.int(options.length)]!;
    }
    const card = hand[index]!;
    let desired: GridPos;
    if (threat) {
      const cell = simToCell(threat.pos, grid.cfg)!;
      desired = {
        col: cell.col,
        row: cell.row + back * (card.id === "crossbowman" ? rules.supportGap : 0),
      };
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
    const cell = grid.canPlaceUnit(desired, side)
      ? desired
      : grid.placementCells(side).sort((a, b) => distance(a) - distance(b))[0];
    if (!cell) return [];
    return [{ type: "play_card", tick, side, handIndex: index, pos: cellCenter(cell, grid.cfg) }];
  }
}
