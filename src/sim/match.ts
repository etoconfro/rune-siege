import rules from "../data/match.json";
import type { Side } from "../shared/grid";
import type { Tower } from "./combat";
import { secondsToTicks, TICK_RATE } from "./core";

const regulation = secondsToTicks(rules.durationSeconds);
const overtimeEnd = regulation + secondsToTicks(rules.overtimeSeconds);
const doubleAt = regulation - secondsToTicks(rules.doubleManaSeconds);
export type Result = Side | "draw";

export class Match {
  private elapsed = 0;
  private extra = false;
  private outcome: Result | null = null;
  private readonly score = { player: 0, enemy: 0 };

  get tick() {
    return this.elapsed;
  }
  get overtime() {
    return this.extra;
  }
  get doubleMana() {
    return this.elapsed >= doubleAt;
  }
  get result() {
    return this.outcome;
  }
  get crowns(): Readonly<Record<Side, number>> {
    return this.score;
  }
  get secondsLeft() {
    return Math.ceil(((this.extra ? overtimeEnd : regulation) - this.elapsed) / TICK_RATE);
  }

  destroyed(tower: Readonly<Tower>) {
    const attacker = tower.side === "enemy" ? "player" : "enemy";
    if (tower.slot.kind === "king") {
      this.score[attacker] = rules.kingCrowns;
      this.outcome = attacker;
    } else {
      this.score[attacker]++;
      if (this.extra) this.outcome = attacker;
    }
  }

  finishTick(towers: readonly Readonly<Tower>[]) {
    this.elapsed++;
    if (this.outcome) return;
    if (this.elapsed === regulation) {
      const { player, enemy } = this.score;
      if (player === enemy) this.extra = true;
      else this.outcome = player > enemy ? "player" : "enemy";
    } else if (this.elapsed === overtimeEnd) {
      // Павшие башни уже учтены в коронах. Сравниваем потерянные HP уцелевших.
      const loss = { player: 0, enemy: 0 };
      for (const t of towers) if (t.hp > 0) loss[t.side] = Math.max(loss[t.side], t.maxHp - t.hp);
      this.outcome =
        loss.player === loss.enemy ? "draw" : loss.player < loss.enemy ? "player" : "enemy";
    }
  }
}
