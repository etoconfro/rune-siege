import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Side } from "../shared/grid";

/**
 * Грифон: своя низкополигональная модель, собранная из простых фигур, и анимация кодом.
 * Готовой анимированной модели CC0 нет (см. docs/DECISIONS.md). Тело — одна сетка с
 * цветами в вершинах, каждое крыло — две части (плечо и маховые перья), всего 5 вызовов
 * отрисовки на грифона. Геометрия общая для всех грифонов одной стороны.
 */

const TEAM = { player: 0x2f63e8, enemy: 0xe2402c };
const FUR = 0xc99a5b;
const FUR_DARK = 0x8f6235;
const FEATHER = 0xf6f0e2;
const BEAK = 0xf2b632;
const WING = 0x9c6b3c;
const WING_TIP = 0x4f3420;

function paint(geometry: THREE.BufferGeometry, hex: number) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const color = new THREE.Color(hex);
  const n = g.getAttribute("position").count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(colors, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute("uv");
  return g;
}

function part(
  geometry: THREE.BufferGeometry,
  hex: number,
  { pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0] } = {},
) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...(pos as [number, number, number])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot as [number, number, number]))),
    new THREE.Vector3(...(scale as [number, number, number])),
  );
  return paint(geometry.clone().applyMatrix4(m), hex);
}

function bodyGeometry(side: Side) {
  const ball = (r: number) => new THREE.IcosahedronGeometry(r, 1);
  const pieces = [
    // Львиное туловище и белая пернатая грудь.
    part(ball(0.5), FUR, { pos: [0, 0, -0.2], scale: [0.72, 0.66, 1.25] }),
    part(ball(0.45), FEATHER, { pos: [0, 0.12, 0.34], scale: [0.82, 0.9, 0.8] }),
    // Орлиная голова, клюв с крючком, глаза и пёрышки-«уши».
    part(ball(0.3), FEATHER, { pos: [0, 0.58, 0.62], scale: [0.9, 1, 1.08] }),
    part(new THREE.ConeGeometry(0.11, 0.34, 4), BEAK, {
      pos: [0, 0.53, 0.98],
      rot: [Math.PI / 2 + 0.25, 0, 0],
    }),
    part(new THREE.ConeGeometry(0.05, 0.14, 4), BEAK, {
      pos: [0, 0.43, 1.1],
      rot: [Math.PI, 0, 0],
    }),
    ...[-1, 1].flatMap((s) => [
      part(new THREE.BoxGeometry(0.07, 0.07, 0.04), 0x1b1512, { pos: [s * 0.15, 0.66, 0.84] }),
      part(new THREE.ConeGeometry(0.06, 0.26, 4), FEATHER, {
        pos: [s * 0.12, 0.86, 0.5],
        rot: [-0.7, 0, s * -0.3],
      }),
      // Передние лапы — орлиные, задние — львиные.
      part(new THREE.CylinderGeometry(0.06, 0.05, 0.42, 5), BEAK, {
        pos: [s * 0.2, -0.36, 0.42],
        rot: [0.25, 0, 0],
      }),
      part(new THREE.ConeGeometry(0.09, 0.16, 4), 0x3a2f2a, {
        pos: [s * 0.2, -0.6, 0.5],
        rot: [Math.PI / 2, 0, 0],
      }),
      part(new THREE.BoxGeometry(0.17, 0.46, 0.2), FUR, {
        pos: [s * 0.24, -0.38, -0.6],
        rot: [-0.3, 0, 0],
      }),
      part(new THREE.BoxGeometry(0.19, 0.1, 0.24), FUR_DARK, { pos: [s * 0.24, -0.62, -0.52] }),
    ]),
    // Хвост с кисточкой.
    part(new THREE.CylinderGeometry(0.04, 0.05, 0.7, 5), FUR, {
      pos: [0, 0.1, -0.95],
      rot: [-1.05, 0, 0],
    }),
    part(ball(0.13), FUR_DARK, { pos: [0, 0.38, -1.22] }),
    // Попона цвета команды с золотой каймой.
    part(new THREE.BoxGeometry(0.66, 0.06, 0.62), TEAM[side], { pos: [0, 0.32, -0.12] }),
    part(new THREE.BoxGeometry(0.7, 0.04, 0.08), 0xffd35a, { pos: [0, 0.33, 0.2] }),
  ];
  return mergeGeometries(pieces)!;
}

/** Плечо крыла: вдоль +X от точки крепления. */
function innerWing(side: Side) {
  return mergeGeometries([
    part(new THREE.BoxGeometry(0.72, 0.06, 0.5), WING, { pos: [0.36, 0, -0.05] }),
    part(new THREE.BoxGeometry(0.72, 0.065, 0.1), TEAM[side], { pos: [0.36, 0.005, 0.17] }),
    part(new THREE.BoxGeometry(0.6, 0.05, 0.22), FEATHER, { pos: [0.34, -0.01, -0.36] }),
  ])!;
}

/** Маховые перья: веер вдоль +X. */
function outerWing() {
  const feathers = [0, 1, 2, 3].map((i) =>
    part(new THREE.BoxGeometry(0.72 - i * 0.08, 0.04, 0.16), i < 2 ? WING_TIP : WING, {
      pos: [0.34 - i * 0.04, 0, 0.12 - i * 0.16],
      rot: [0, -0.12 - i * 0.16, 0],
    }),
  );
  return mergeGeometries(feathers)!;
}

const cache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, make: () => THREE.BufferGeometry) => {
  let g = cache.get(key);
  if (!g) cache.set(key, (g = make()));
  return g;
};
let material: THREE.MeshLambertMaterial | undefined;

/** Тот же набор методов, что у Actor из models.ts. */
export class GriffinActor {
  readonly body = new THREE.Group();
  private readonly pose = new THREE.Group();
  private readonly wings: { shoulder: THREE.Group; tip: THREE.Group; sign: number }[] = [];
  private phase = Math.random() * Math.PI * 2;
  private readyAt = 0;
  private attackTime = -1;
  private deathTime = -1;

  constructor(
    side: Side,
    /** Высота полёта: при смерти грифон падает на землю. */
    private readonly altitude = 2.25,
  ) {
    material ??= new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const torso = new THREE.Mesh(
      cached("body" + side, () => bodyGeometry(side)),
      material,
    );
    torso.castShadow = true;
    this.pose.add(torso);
    for (const sign of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(sign * 0.28, 0.3, 0.12);
      shoulder.scale.x = sign;
      const inner = new THREE.Mesh(
        cached("inner" + side, () => innerWing(side)),
        material,
      );
      const tip = new THREE.Group();
      tip.position.x = 0.7;
      const outer = new THREE.Mesh(cached("outer", outerWing), material);
      inner.castShadow = outer.castShadow = true;
      tip.add(outer);
      shoulder.add(inner, tip);
      this.pose.add(shoulder);
      this.wings.push({ shoulder, tip, sign });
    }
    this.pose.scale.setScalar(1.2);
    this.body.add(this.pose);
  }

  update(delta: number, moving: boolean, readyAt: number) {
    if (readyAt > this.readyAt) {
      this.readyAt = readyAt;
      this.attackTime = 0;
    }
    const attacking = this.attackTime >= 0 && this.attackTime < 0.45;
    if (this.attackTime >= 0) this.attackTime += delta;
    this.phase += delta * Math.PI * 2 * (moving ? 3 : 2.1);
    const flap = Math.sin(this.phase);
    // Бросок: подаётся вперёд и вниз, крылья вскинуты.
    const a = attacking ? Math.sin((this.attackTime / 0.45) * Math.PI) : 0;
    this.pose.position.set(0, 0.12 * Math.cos(this.phase) - 0.15 * a, 0.45 * a);
    this.pose.rotation.x = (moving ? 0.14 : 0.04) + 0.45 * a;
    for (const w of this.wings) {
      // Левое крыло зеркальное (scale.x = -1), поэтому угол плеча берём со знаком стороны.
      w.shoulder.rotation.z = w.sign * ((0.15 + 0.62 * flap) * (1 - a) + 1.1 * a);
      w.tip.rotation.z = 0.5 * Math.sin(this.phase - 0.7) * (1 - a) + 0.3 * a;
    }
  }

  die() {
    this.deathTime = 0;
  }

  updateDeath(delta: number) {
    if (this.deathTime < 0) return;
    this.deathTime += delta;
    const t = Math.min(1, this.deathTime / 0.75);
    // Крылья складываются, грифон заваливается набок и падает на землю.
    for (const w of this.wings) {
      w.shoulder.rotation.z = THREE.MathUtils.lerp(w.shoulder.rotation.z, w.sign * -0.35, 0.2);
      w.tip.rotation.z = THREE.MathUtils.lerp(w.tip.rotation.z, -0.8, 0.2);
    }
    this.pose.rotation.z = 1.3 * t;
    this.pose.position.y = -(this.altitude - 0.45) * t * t;
  }

  dispose() {}
}
