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
  g.update(0.05, true, 0);
  const first = wing();
  g.update(0.1, true, 0);
  expect(wing()).not.toBeCloseTo(first);
  g.die();
  for (let i = 0; i < 20; i++) g.updateDeath(0.05);
  let pose = g.body.children[0]!;
  expect(pose.position.y).toBeCloseTo(-(2.25 - 0.45));
  expect(pose.rotation.z).toBeGreaterThan(1);
});
