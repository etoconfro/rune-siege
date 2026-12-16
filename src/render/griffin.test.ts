import { expect, it } from "vitest";
import { Mesh } from "three";
import { GriffinActor } from "./griffin";

const meshes = (a: GriffinActor) => {
  const list: Mesh[] = [];
  a.body.traverse((n) => n instanceof Mesh && list.push(n));
  return list;
};

it("грифон — 5 сеток с общей геометрией у грифонов одной стороны", () => {
  const a = new GriffinActor("player"),
    b = new GriffinActor("player"),
    enemy = new GriffinActor("enemy");
  expect(meshes(a)).toHaveLength(5);
  expect(meshes(a)[0]!.geometry).toBe(meshes(b)[0]!.geometry);
  expect(meshes(a)[0]!.geometry).not.toBe(meshes(enemy)[0]!.geometry);
});

it("машет крыльями, а погибнув — падает на землю", () => {
  const g = new GriffinActor("enemy", 2.25);
  const wing = () => meshes(g)[1]!.parent!.rotation.z;
  // Крыло за полсекунды проходит заметный размах (фаза взмаха случайная).
  const angles: number[] = [];
  for (let i = 0; i < 10; i++) {
    g.update(0.05, true, 0);
    angles.push(wing());
  }
  expect(Math.max(...angles) - Math.min(...angles)).toBeGreaterThan(0.2);
  g.die();
  for (let i = 0; i < 20; i++) g.updateDeath(0.05);
  let pose = g.body.children[0]!;
  expect(pose.position.y).toBeCloseTo(-(2.25 - 0.45));
  expect(pose.rotation.z).toBeGreaterThan(1);
});

it("грифон из Blender: сетки из griffin.glb, седло цвета команды, до 10 000 треугольников", async () => {
  // Тесты идут в Node; типов Node в проекте нет, поэтому описываем нужную функцию сами.
  const fs = "node:fs";
  const { readFileSync } = (await import(/* @vite-ignore */ fs)) as {
    readFileSync(path: URL): Uint8Array;
  };
  const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
  const { griffinParts } = await import("./models");
  const { setGriffinParts } = await import("./griffin");
  const file = readFileSync(new URL("../../public/models/units/griffin.glb", import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "");
  setGriffinParts(griffinParts(gltf));
  const a = new GriffinActor("player");
  const enemy = new GriffinActor("enemy");
  const list = meshes(a);
  expect(list).toHaveLength(5);
  const tris = list.reduce((n, m) => n + m.geometry.getAttribute("position").count / 3, 0);
  expect(tris).toBeLessThan(10_000);
  expect(list[0]!.geometry.getAttribute("color").itemSize).toBe(3);
  expect(list[0]!.geometry).not.toBe(meshes(enemy)[0]!.geometry);
  // Лапы на прежней высоте: при смерти грифон падает ровно на землю.
  list[0]!.geometry.computeBoundingBox();
  expect(list[0]!.geometry.boundingBox!.min.y).toBeCloseTo(-0.62, 1);
});
