import { expect, it } from "vitest";
import {
  AnimationClip,
  Group,
  NumberKeyframeTrack,
  Mesh,
  BoxGeometry,
  MeshBasicMaterial,
  Texture,
} from "three";
import { ArenaGrid, cellCenter } from "../shared/grid";
import { cards } from "../sim/cards";
import { Simulation } from "../sim/units";
import { Actor } from "./models";
import { facing } from "./facing";

it("смотрит вдоль движения и сохраняет поворот при остановке", () => {
  const center = { x: 0, y: 0 };
  expect(facing(center, { x: 0, y: 1 }, 0)).toBe(Math.PI);
  expect(facing(center, { x: -1, y: 0 }, 0)).toBe(-Math.PI / 2);
  expect(facing(center, center, 1.5)).toBe(1.5);
});

it("арбалетчик разворачивается к цели через реку", () => {
  const sim = new Simulation(new ArenaGrid());
  const commands = (["player", "enemy"] as const).map((side) => {
    sim.players[side].hand[0] = cards.find((c) => c.id === "crossbowman")!;
    return {
      type: "play_card" as const,
      tick: 0,
      side,
      handIndex: 0,
      pos: cellCenter(side === "player" ? { col: 4, row: 14 } : { col: 2, row: 17 }),
    };
  });
  sim.tick(commands);
  const [a, b] = sim.units;
  for (let i = 0; i < a!.deployUntil; i++) sim.tick();
  expect(sim.projectiles.map((shot) => [shot.source.id, shot.target.id])).toEqual([
    [a!.id, b!.id],
    [b!.id, a!.id],
  ]);
});

function model() {
  const root = new Group();
  root.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: new Texture() })));
  const clip = (name: string, x: number) =>
    new AnimationClip(name, 1, [new NumberKeyframeTrack(".position[x]", [0, 1], [x, x])]);
  return {
    root,
    clips: {
      idle: clip("idle", 1),
      walk: clip("walk", 2),
      attack: clip("attack", 3),
      death: clip("death", 4),
    },
    walkSpeed: 1,
  };
}

it("клоны делят ресурсы, но переключают анимации независимо", () => {
  const template = model();
  const a = new Actor(template),
    b = new Actor(template);
  const first = a.body.children[0] as Mesh,
    second = b.body.children[0] as Mesh;
  expect(first).not.toBe(second);
  expect(first.geometry).toBe(second.geometry);
  expect(first.material).toBe(second.material);
  a.update(0.15, true, 0);
  b.update(0.15, false, 0);
  expect(a.body.position.x).toBe(2);
  expect(b.body.position.x).toBe(1);
  a.update(0.15, false, 24);
  expect(a.body.position.x).toBe(3);
  a.update(0.6, false, 24);
  a.update(0.15, false, 24);
  expect(a.body.position.x).toBe(1);
  a.update(0.15, false, 48);
  expect(a.body.position.x).toBe(3);
  a.die();
  a.updateDeath(0.95);
  expect(a.body.position.x).toBe(4);
  expect(b.body.position.x).toBe(1);
  a.dispose();
  b.dispose();
});

it("темп шагов следует за скоростью бойца", () => {
  const template = model();
  template.clips.walk = new AnimationClip("walk", 1, [
    new NumberKeyframeTrack(".position[x]", [0, 1], [0, 1]),
  ]);
  const slow = new Actor(template),
    fast = new Actor(template);
  slow.update(0.25, true, 0, 1);
  fast.update(0.25, true, 0, 2);
  expect(slow.body.position.x).toBeCloseTo(0.25);
  expect(fast.body.position.x).toBeCloseTo(0.5);
  slow.dispose();
  fast.dispose();
});
