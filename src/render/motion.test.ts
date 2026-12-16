import { describe, expect, it } from "vitest";
import {
  deathScale,
  Glide,
  Recoil,
  DROP_MS,
  LAND_MS,
  SWINGS,
  knockback,
  landing,
  lunge,
  turn,
} from "./motion";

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

describe("отдача и полёт", () => {
  it("волна поднимает бойца, укладывает и возвращает в строй", () => {
    const r = new Recoil();
    r.kick(100, -3, 4, 1, true);
    r.update(450);
    expect(r.lift).toBeCloseTo(1.8);
    expect(r.tilt).toBeGreaterThan(Math.PI);
    expect(r.x / r.z).toBeCloseTo(-0.75);
    r.kick(450, 1, 0, 0.1, false);
    expect(r.update(799)).toBe(false);
    expect(r.update(800)).toBe(true);
    expect(r.lift).toBeCloseTo(0);
    expect(r.tilt).toBeGreaterThan(1);
    expect(r.update(920)).toBe(false);
    expect(r.lift).toBeGreaterThan(0);
    expect(r.lift).toBeLessThan(0.2);
    r.update(1500);
    expect(Math.hypot(r.x, r.z, r.lift, r.tilt)).toBe(0);
  });

  it("последний удар задаёт направление падения без возврата к атакующему", () => {
    const r = new Recoil();
    r.kick(0, 1, 0, 0.3, false);
    r.kick(50, 0, -1, 0.2, false);
    r.die(50, Math.PI / 2, 1);
    r.update(200);
    expect(r.lift).toBeGreaterThan(0);
    r.update(900);
    expect(r.x).toBeCloseTo(0);
    expect(r.z).toBeCloseTo(-1.35);
    expect(r.lift).toBe(0);
  });

  it("смертельная волна сохраняет полёт, после падения тело остаётся на месте", () => {
    const r = new Recoil();
    r.blast(0, 1, 0, "rat-pack", false);
    r.die(0, 0, 1);
    r.update(350);
    expect(r.lift).toBeCloseTo(1.8);
    expect(r.update(790)).toBe(true);
    r.update(1100);
    expect(r.x).toBeCloseTo(1.5);
    expect(r.tilt).toBe(0);
    expect(deathScale(2100)).toBe(1);
    expect(deathScale(2300)).toBe(0);
  });

  it("добивающий удар в полёте меняет направление без второго кувырка", () => {
    const r = new Recoil();
    r.blast(0, 1, 0, "rune-guard", false);
    r.update(350);
    r.kick(350, 0, 1, 0.2, false, true);
    r.die(350, 0, 1);
    r.update(350);
    expect(r.lift).toBeCloseTo(1.8);
    r.update(1050);
    expect(r.lift).toBe(0);
    expect(r.z).toBeCloseTo(1.35);
    expect(r.x).toBeCloseTo(0);
    expect(r.tilt).toBe(0);
  });

  it("в спокойном режиме волна не подбрасывает и не крутит бойца", () => {
    const r = new Recoil();
    r.blast(0, 1, 0, "rune-guard", true);
    r.update(60);
    expect(r.x).toBeGreaterThan(0);
    expect(r.x).toBeLessThan(0.25);
    expect(r.tilt).toBe(0);
    expect(r.lift).toBe(0);
  });

  it("первый кадр без рывка, дальнейшее сглаживание не зависит от частоты кадров", () => {
    const a = new Glide(),
      b = new Glide();
    for (const g of [a, b]) g.follow(5, 4, true, 0);
    expect(a.x).toBe(5);
    a.follow(6, 4, true, 0.1);
    for (let i = 0; i < 6; i++) b.follow(6, 4, true, 1 / 60);
    expect(a.x).toBeCloseTo(b.x);
    expect(a.x).toBeLessThan(6);
    expect(a.roll(8, 0.1)).toBeLessThan(0);
    expect(b.roll(-8, 0.1)).toBeGreaterThan(0);
    expect(a.roll(0, 1)).toBeCloseTo(0);
  });
});

it.each([
  ["rat-pack", 1.5],
  ["crossbowman", 1.4],
  ["rune-guard", 1.1],
] as const)("руна отбрасывает %s, затем боец встаёт", (id, distance) => {
  const r = new Recoil();
  r.blast(0, 0, -1, id, false);
  r.update(350);
  expect(r.lift).toBeGreaterThan(1);
  expect(r.update(820)).toBe(true);
  expect(r.z).toBeCloseTo(-distance);
  r.update(1400);
  expect([r.lift, r.z, r.tilt]).toEqual([0, 0, 0]);
});
