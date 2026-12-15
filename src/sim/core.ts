/**
 * Базовые правила симуляции. Подробнее — docs/ARCHITECTURE.md.
 * Симуляция не знает про DOM, Three.js, Date и Math.random.
 */
import type { Side, SimPos } from "../shared/grid";

/** Тиков симуляции в секунду. Всё игровое время измеряется в тиках. */
export const TICK_RATE = 20;

export type Tick = number;

export function secondsToTicks(seconds: number): Tick {
  return Math.round(seconds * TICK_RATE);
}

export function ticksToSeconds(ticks: Tick): number {
  return ticks / TICK_RATE;
}

/**
 * Любое действие игрока — команда с номером тика.
 * Список команд + seed полностью воспроизводит матч (реплей, сервер).
 */
export type GameCommand = {
  readonly type: "play_card";
  readonly tick: Tick;
  readonly side: Side;
  /** Индекс карты в руке (0–3). */
  readonly handIndex: number;
  readonly pos: SimPos;
};

/**
 * Детерминированный генератор случайных чисел (mulberry32).
 * Единственный разрешённый источник случайности в симуляции.
 */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Число в [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Целое в [0, maxExclusive). */
  int(maxExclusive: number): number {
    return Math.floor(this.next() * maxExclusive);
  }

  /** Состояние, чтобы сохранить и восстановить генератор. */
  getState(): number {
    return this.state;
  }
}
