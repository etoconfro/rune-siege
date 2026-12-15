import { describe, expect, it } from "vitest";
import { SeededRandom, secondsToTicks, ticksToSeconds, TICK_RATE } from "./core";

describe("время", () => {
  it("20 тиков в секунду", () => {
    expect(TICK_RATE).toBe(20);
    expect(secondsToTicks(3)).toBe(60);
    expect(ticksToSeconds(30)).toBe(1.5);
  });
});

describe("SeededRandom", () => {
  it("одинаковый seed — одинаковая последовательность", () => {
    const a = new SeededRandom(42);
    const b = new SeededRandom(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it("разный seed — разные последовательности", () => {
    expect(new SeededRandom(1).next()).not.toBe(new SeededRandom(2).next());
  });

  it("значения в [0,1) и int в нужном диапазоне", () => {
    const r = new SeededRandom(7);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      const n = r.int(4);
      expect(Number.isInteger(n) && n >= 0 && n < 4).toBe(true);
    }
  });

  it("состояние можно сохранить и продолжить с того же места", () => {
    const a = new SeededRandom(123);
    a.next();
    const b = new SeededRandom(a.getState());
    expect(b.next()).toBe(a.next());
  });
});
