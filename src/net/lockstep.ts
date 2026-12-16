import type { GameCommand, Tick } from "../sim/core";
import type { Side } from "../shared/grid";

/**
 * Онлайн «шаг в шаг» (lockstep). Оба игрока считают один и тот же бой у себя,
 * по сети идут только команды. Команда, сыгранная в тик t, выполняется в тик t + INPUT_DELAY
 * у обоих. За это время она успевает долететь до соперника. Если его кадр к нужному тику
 * ещё не пришёл, игра ждёт. Без DOM и сети: только порядок команд, его можно проверить тестом.
 */

/** Задержка ввода в тиках: 6 тиков = 0,3 с при 20 тиках в секунду. */
export const INPUT_DELAY = 6;

export type Move = Omit<GameCommand, "tick" | "side">;

/** Кадр одного игрока: его команды на тик t (часто пустой список). */
export interface Frame {
  t: Tick;
  c: Move[];
}

export class Lockstep {
  private readonly mine = new Map<Tick, Move[]>();
  private readonly theirs = new Map<Tick, Move[]>();
  private draft: Move[] = [];
  private sentUpTo = INPUT_DELAY - 1;

  constructor(
    readonly local: Side,
    private readonly send: (frame: Frame) => void,
  ) {}

  get remote(): Side {
    return this.local === "player" ? "enemy" : "player";
  }

  /** Игрок сыграл карту: она уйдёт в ближайшем кадре. */
  play(move: Move) {
    this.draft.push(move);
  }

  receive(frame: Frame) {
    this.theirs.set(frame.t, frame.c);
  }

  /**
   * Перед тиком t: отправляет свой кадр на t + INPUT_DELAY и возвращает команды тика t
   * в одном порядке у обоих (сначала "player", потом "enemy"), или null, если кадр
   * соперника ещё не пришёл и надо подождать.
   */
  step(t: Tick): GameCommand[] | null {
    while (this.sentUpTo < t + INPUT_DELAY) {
      const at = ++this.sentUpTo;
      const moves = this.draft;
      this.draft = [];
      this.mine.set(at, moves);
      this.send({ t: at, c: moves });
    }
    if (t >= INPUT_DELAY && !this.theirs.has(t)) return null;
    const stamp = (side: Side, moves: readonly Move[] = []) =>
      moves.map((m): GameCommand => ({ ...m, type: "play_card", tick: t, side }));
    const own = stamp(this.local, this.mine.get(t));
    const other = stamp(this.remote, this.theirs.get(t));
    this.mine.delete(t);
    this.theirs.delete(t);
    return this.local === "player" ? [...own, ...other] : [...other, ...own];
  }
}
