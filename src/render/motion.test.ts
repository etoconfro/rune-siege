import { describe, expect, it } from "vitest";
import { DROP_MS, LAND_MS, SWINGS, knockback, landing, lunge, turn } from "./motion";

describe("ощущение бойцов", () => {
  it("выпад начинается и заканчивается на месте, с замахом назад и пиком вперёд", () => {
    const reach = 0.4;
    expect(lunge(0, reach)).toBe(0);
    expect(lunge(1, reach)).toBe(0);
    expect(lunge(0.18, reach)).toBeLessThan(0);
    expect(lunge(0.42, reach)).toBeCloseTo(reach);
    expect(lunge(0.99, reach)).toBeLessThan(0.01);
  });

  it("выстрел отбрасывает стрелка назад", () => {
    expect(lunge(0.12, -0.2)).toBeCloseTo(-0.2);
    expect(lunge(0.5, -0.2)).toBeLessThan(0);
  });

  it("отлёт цели без рывков на концах", () => {
    expect(knockback(0)).toBe(0);
    expect(knockback(0.18)).toBeCloseTo(1);
    expect(knockback(0.999)).toBeLessThan(0.001);
  });

  it("появление: падение, сплющивание, покой", () => {
    expect(landing(0).lift).toBeGreaterThan(2);
    expect(landing(DROP_MS).stretch).toBeCloseTo(0.7);
    const rest = landing(DROP_MS + LAND_MS);
    expect(rest.lift).toBe(0);
    expect(rest.stretch).toBeCloseTo(1);
  });

  it("поворот идёт по кратчайшей дуге через ±180°", () => {
    const next = turn(3, -3, 10, 0.016);
    expect(next).toBeGreaterThan(3);
    expect(turn(1, 2, 1000, 1)).toBeCloseTo(2);
  });

  it("у каждого бойца с ударом есть движение", () => {
    for (const id of ["rune-guard", "rat-pack", "stone-golem", "crossbowman", "griffin"])
      expect(SWINGS[id]).toBeDefined();
  });
});
