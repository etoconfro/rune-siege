import { describe, expect, it } from "vitest";
import { Glide, Recoil, DROP_MS, LAND_MS, SWINGS, knockback, landing, lunge, turn } from "./motion";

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
    r.update(280);
    expect(r.lift).toBeCloseTo(0.72);
    expect(r.x / r.z).toBeCloseTo(-0.75);
    r.kick(280, 1, 0, 0.1, false);
    r.update(460);
    expect(r.lift).toBeCloseTo(0);
    expect(r.tilt).toBeGreaterThan(1);
    r.update(520);
    expect(r.lift).toBeGreaterThan(0);
    expect(r.lift).toBeLessThan(0.1);
    r.update(850);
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
    expect(r.x).toBe(0);
    expect(r.z).toBeCloseTo(-0.4);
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
