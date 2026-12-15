import { expect, it } from "vitest";
import { nearestAllowed } from "./placement";

const zone = [
  { x: 0, z: 0 },
  { x: 1, z: 0 },
];

it("внутри зоны оставляет точку как есть", () => {
  expect(nearestAllowed({ x: 0.2, z: -0.3 }, zone)).toEqual({ x: 0.2, z: -0.3 });
});

it("за границей прижимает к ближайшему краю и скользит вдоль него", () => {
  const p = nearestAllowed({ x: 0.7, z: -5 }, zone)!;
  expect(p.x).toBeCloseTo(0.7);
  expect(p.z).toBeCloseTo(-0.49);
});

it("для зданий выбирает центр ближайшей клетки", () => {
  expect(nearestAllowed({ x: 3, z: 0.2 }, zone, 1, true)).toEqual({ x: 1, z: 0 });
});

it("без разрешённых клеток возвращает null", () => {
  expect(nearestAllowed({ x: 0, z: 0 }, [])).toBeNull();
});
