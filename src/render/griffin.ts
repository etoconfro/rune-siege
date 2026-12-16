import { SeededRandom } from "../sim/core";
import { bounce } from "./motion";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Side } from "../shared/grid";

/**
 * Грифон: модель из Blender (`public/models/units/griffin.glb`, цвета в вершинах) и анимация
 * кодом. В файле три сетки: тело, плечо крыла и кончик крыла (от запястья). Пока файл не
 * загружен (или в тестах), рисуется прежний грифон из простых фигур. Тело — одна сетка
 * с седлом цвета команды, каждое крыло — две части, всего 5 вызовов отрисовки на грифона.
 * Геометрия общая для всех грифонов одной стороны.
 */

const wingPhase = new SeededRandom(291);
const TEAM = { player: 0x2f63e8, enemy: 0xe2402c };
const FUR = 0xd2a15e;
const FUR_DARK = 0x94622f;
const FEATHER = 0xfbf6ea;
const FEATHER_SHADE = 0xe6d8bb;
const BEAK = 0xf5b72e;
const BEAK_DARK = 0xd68f17;
const WING = 0xb07b45;
const WING_TIP = 0x5a3a20;
const GOLD = 0xffd35a;
const INK = 0x1b1512;

function paint(geometry: THREE.BufferGeometry, hex: number, tipHex?: number, length = 1) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const base = new THREE.Color(hex);
  const tip = new THREE.Color(tipHex ?? hex);
  const pos = g.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  // Перо темнеет к кончику: цвет зависит от расстояния вдоль оси X.
  for (let i = 0; i < pos.count; i++)
    c.copy(base)
      .lerp(tip, THREE.MathUtils.clamp(pos.getX(i) / length, 0, 1) ** 2)
      .toArray(colors, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute("uv");
  return g;
}

type Place = { pos?: number[]; scale?: number[]; rot?: number[] };
function part(geometry: THREE.BufferGeometry, hex: number, place: Place = {}, tipHex?: number) {
  const { pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0] } = place;
  // Градиент считаем до поворота: перо вытянуто вдоль +X.
  const painted = paint(geometry.clone(), hex, tipHex, featherLength(geometry));
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...(pos as [number, number, number])),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot as [number, number, number]))),
    new THREE.Vector3(...(scale as [number, number, number])),
  );
  return painted.applyMatrix4(m);
}

function featherLength(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  return Math.max(1e-3, g.boundingBox!.max.x);
}

const ball = (r: number) => new THREE.SphereGeometry(r, 14, 10);

/** Перо-лепесток: плоское, вдоль +X, ширина по Z. */
function feather(length: number, width: number) {
  const s = new THREE.Shape();
  s.moveTo(0, -width * 0.3);
  s.quadraticCurveTo(length * 0.55, -width * 0.62, length, 0);
  s.quadraticCurveTo(length * 0.55, width * 0.62, 0, width * 0.3);
  s.lineTo(0, -width * 0.3);
  return new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: false, curveSegments: 5 })
    .translate(0, 0, -0.02)
    .rotateX(Math.PI / 2);
}

function bodyGeometry(side: Side) {
  const team = TEAM[side];
  const pieces = [
    // Львиное туловище, пернатая грудь и воротник.
    part(ball(0.5), FUR, { pos: [0, 0, -0.22], scale: [0.74, 0.66, 1.2] }),
    part(ball(0.42), FEATHER, { pos: [0, 0.1, 0.3], scale: [0.86, 0.95, 0.78] }),
    part(ball(0.3), FEATHER_SHADE, { pos: [0, 0.36, 0.5], scale: [1.12, 0.72, 0.92] }),
    // Крупная голова — мультяшные пропорции.
    part(ball(0.35), FEATHER, { pos: [0, 0.7, 0.7] }),
    part(ball(0.3), FEATHER_SHADE, { pos: [0, 0.74, 0.58], scale: [1.02, 0.92, 0.9] }),
    // Клюв: верхний с крючком и нижний.
    part(new THREE.ConeGeometry(0.13, 0.38, 8), BEAK, {
      pos: [0, 0.64, 1.08],
      rot: [Math.PI / 2 + 0.38, 0, 0],
    }),
    part(new THREE.ConeGeometry(0.055, 0.15, 6), BEAK_DARK, {
      pos: [0, 0.5, 1.2],
      rot: [Math.PI, 0, 0],
    }),
    part(new THREE.ConeGeometry(0.08, 0.22, 6), BEAK_DARK, {
      pos: [0, 0.55, 1.0],
      rot: [Math.PI / 2 + 0.75, 0, 0],
    }),
    ...[-1, 1].flatMap((s) => [
      // Большие глаза с бликом и сердитая бровь.
      part(ball(0.09), 0xffffff, { pos: [s * 0.16, 0.77, 0.96], scale: [1, 1.15, 0.6] }),
      part(ball(0.052), INK, { pos: [s * 0.165, 0.765, 1.005] }),
      part(ball(0.018), 0xffffff, { pos: [s * 0.145, 0.795, 1.045] }),
      part(new THREE.BoxGeometry(0.17, 0.045, 0.05), FUR_DARK, {
        pos: [s * 0.16, 0.88, 0.96],
        rot: [0, 0, s * -0.38],
      }),
      // Хохолок цвета команды.
      part(new THREE.ConeGeometry(0.055, 0.34, 6), team, {
        pos: [s * 0.09, 1.02, 0.56],
        rot: [-0.95, 0, s * -0.35],
      }),
      // Передние лапы — орлиные, с пернатыми «штанами» и когтями.
      part(ball(0.15), FEATHER, { pos: [s * 0.2, -0.2, 0.38], scale: [1, 1.2, 1] }),
      part(new THREE.CylinderGeometry(0.055, 0.045, 0.36, 6), BEAK, {
        pos: [s * 0.2, -0.42, 0.44],
        rot: [0.25, 0, 0],
      }),
      ...[-1, 0, 1].map((k) =>
        part(new THREE.ConeGeometry(0.03, 0.13, 5), INK, {
          pos: [s * 0.2 + k * 0.05, -0.62, 0.55],
          rot: [Math.PI / 2 + 0.4, 0, k * 0.3],
        }),
      ),
      // Задние лапы — львиные.
      part(ball(0.36), FUR, { pos: [s * 0.25, -0.12, -0.56], scale: [0.55, 0.75, 0.75] }),
      part(new THREE.CylinderGeometry(0.08, 0.07, 0.34, 6), FUR, {
        pos: [s * 0.27, -0.44, -0.6],
      }),
      part(ball(0.11), FUR_DARK, { pos: [s * 0.27, -0.62, -0.52], scale: [1, 0.6, 1.3] }),
      // Попона: свисающие края цвета команды с золотой каймой.
      part(new THREE.BoxGeometry(0.04, 0.3, 0.52), team, { pos: [s * 0.37, 0.14, -0.14] }),
      part(new THREE.BoxGeometry(0.05, 0.05, 0.54), GOLD, { pos: [s * 0.375, -0.01, -0.14] }),
    ]),
    // Седло на спине.
    part(new THREE.CylinderGeometry(0.35, 0.37, 0.07, 18), team, {
      pos: [0, 0.32, -0.14],
      scale: [1, 1, 1.25],
    }),
    part(new THREE.TorusGeometry(0.36, 0.025, 6, 22), GOLD, {
      pos: [0, 0.35, -0.14],
      rot: [Math.PI / 2, 0, 0],
      scale: [1, 1.25, 1],
    }),
    part(ball(0.06), GOLD, { pos: [0, 0.4, -0.14] }),
    // Хвост дугой вверх с кисточкой.
    ...[0, 1, 2, 3].map((i) =>
      part(new THREE.CylinderGeometry(0.05 - i * 0.006, 0.058 - i * 0.006, 0.26, 6), FUR, {
        pos: [0, 0.02 + i * 0.14 + i * i * 0.025, -0.82 - i * 0.16 + i * i * 0.015],
        rot: [-1.2 + i * 0.32, 0, 0],
      }),
    ),
    part(ball(0.13), FUR_DARK, { pos: [0, 0.68, -1.2], scale: [0.9, 1.3, 0.9] }),
  ];
  return mergeGeometries(pieces)!;
}

/** Плечо крыла: вдоль +X от точки крепления, кроющие перья назад. */
function innerWing(side: Side) {
  return mergeGeometries([
    part(ball(0.4), WING, { pos: [0.34, 0, -0.02], scale: [1, 0.14, 0.55] }),
    part(ball(0.4), TEAM[side], { pos: [0.34, 0.012, 0.15], scale: [0.95, 0.12, 0.16] }),
    ...[0, 1, 2, 3].map((i) =>
      part(
        feather(0.46, 0.2),
        FEATHER_SHADE,
        { pos: [0.08 + i * 0.17, -0.02, -0.12], rot: [0, 1.25 - i * 0.12, 0] },
        WING,
      ),
    ),
  ])!;
}

/** Маховые перья: веер вдоль +X, кончики темнее. */
function outerWing() {
  const feathers = [0, 1, 2, 3, 4].map((i) =>
    part(
      feather(0.82 - i * 0.07, 0.2),
      WING,
      { pos: [0.02 - i * 0.03, -i * 0.006, 0.08 - i * 0.12], rot: [0, 0.05 + i * 0.2, 0] },
      WING_TIP,
    ),
  );
  return mergeGeometries(feathers)!;
}

/** Сетки из griffin.glb: тело, плечо и кончик правого крыла (левое — зеркально). */
export interface GriffinParts {
  body: THREE.BufferGeometry;
  inner: THREE.BufferGeometry;
  outer: THREE.BufferGeometry;
}
let parts: GriffinParts | undefined;

/** Цвет в вершинах — RGB, как у деталей из кода (glTF может дать RGBA). */
function rgb(geometry: THREE.BufferGeometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  const color = g.getAttribute("color");
  if (color && color.itemSize === 4) {
    const out = new Float32Array(color.count * 3);
    for (let i = 0; i < color.count; i++)
      out.set([color.getX(i), color.getY(i), color.getZ(i)], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  }
  for (const name of Object.keys(g.attributes))
    if (!["position", "normal", "color"].includes(name)) g.deleteAttribute(name);
  return g;
}

/** Подключить модель из Blender. Вызывается после загрузки griffin.glb. */
export function setGriffinParts(loaded: GriffinParts) {
  parts = { body: rgb(loaded.body), inner: rgb(loaded.inner), outer: rgb(loaded.outer) };
  cache.clear();
}

/** Седло и попона цвета команды на спине модели из Blender. */
function teamGear(side: Side) {
  const team = TEAM[side];
  return [
    part(new THREE.CylinderGeometry(0.26, 0.28, 0.06, 18), team, {
      pos: [0, 0.37, -0.2],
      scale: [1, 1, 1.25],
    }),
    part(new THREE.TorusGeometry(0.27, 0.022, 6, 22), GOLD, {
      pos: [0, 0.4, -0.2],
      rot: [Math.PI / 2, 0, 0],
      scale: [1, 1.25, 1],
    }),
    part(ball(0.05), GOLD, { pos: [0, 0.44, -0.2] }),
    ...[-1, 1].flatMap((s) => [
      part(new THREE.BoxGeometry(0.04, 0.24, 0.44), team, {
        pos: [s * 0.3, 0.24, -0.2],
        rot: [0, 0, s * 0.18],
      }),
      part(new THREE.BoxGeometry(0.05, 0.045, 0.46), GOLD, {
        pos: [s * 0.32, 0.12, -0.2],
        rot: [0, 0, s * 0.18],
      }),
    ]),
  ];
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
  downstroke = false;
  private phase = wingPhase.next() * Math.PI * 2;
  private readyAt = 0;
  private attackTime = -1;
  private cruise = 0;
  private deathTime = -1;

  constructor(
    side: Side,
    /** Высота полёта: при смерти грифон падает на землю. */
    private readonly altitude = 2.25,
  ) {
    material ??= new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const model = parts;
    const torso = new THREE.Mesh(
      cached("body" + side, () =>
        model ? mergeGeometries([model.body, ...teamGear(side)])! : bodyGeometry(side),
      ),
      material,
    );
    torso.castShadow = true;
    this.pose.add(torso);
    for (const sign of [-1, 1]) {
      const shoulder = new THREE.Group();
      if (model) shoulder.position.set(sign * 0.2, 0.36, 0.32);
      else shoulder.position.set(sign * 0.28, 0.3, 0.12);
      shoulder.scale.x = sign;
      const inner = new THREE.Mesh(
        model ? model.inner : cached("inner" + side, () => innerWing(side)),
        material,
      );
      const tip = new THREE.Group();
      tip.position.x = 0.7;
      const outer = new THREE.Mesh(model ? model.outer : cached("outer", outerWing), material);
      inner.castShadow = outer.castShadow = true;
      // Крылья — тонкие пластины: обводка «оболочкой» дала бы тёмный двойник.
      inner.userData.noOutline = outer.userData.noOutline = true;
      tip.add(outer);
      shoulder.add(inner, tip);
      this.pose.add(shoulder);
      this.wings.push({ shoulder, tip, sign });
    }
    this.pose.scale.setScalar(1.05);
    this.body.add(this.pose);
  }

  update(delta: number, moving: boolean, readyAt: number) {
    if (readyAt > this.readyAt) {
      this.readyAt = readyAt;
      this.attackTime = 0;
    }
    if (this.attackTime >= 0) this.attackTime += delta;
    const attacking = this.attackTime >= 0 && this.attackTime < 0.45;
    this.cruise += (Number(moving) - this.cruise) * (1 - Math.exp(-6 * delta));
    const previous = this.phase;
    this.phase += delta * Math.PI * 2 * (1.8 + 0.6 * this.cruise);
    this.downstroke = !attacking && Math.sin(previous) >= 0 && Math.sin(this.phase) < 0;
    // Взмах вниз резкий, подъём плавный: так полёт выглядит мощнее.
    const wave = Math.sin(this.phase);
    const flap = wave > 0 ? wave : -Math.pow(-wave, 0.6);
    // Бросок: подаётся вперёд и вниз, крылья вскинуты.
    const a = attacking ? Math.sin((this.attackTime / 0.45) * Math.PI) : 0;
    // Тело чуть поднимается на каждом взмахе вниз.
    this.pose.position.set(0, -0.12 * flap - 0.18 * a, 0.5 * a);
    this.pose.rotation.x = 0.04 + 0.1 * this.cruise + 0.05 * flap + 0.5 * a;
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
    const t = Math.min(1, this.deathTime / 0.52);
    // Крылья складываются, грифон заваливается набок и падает на землю.
    for (const w of this.wings) {
      w.shoulder.rotation.z = THREE.MathUtils.lerp(w.shoulder.rotation.z, w.sign * -0.35, 0.2);
      w.tip.rotation.z = THREE.MathUtils.lerp(w.tip.rotation.z, -0.8, 0.2);
    }
    this.pose.rotation.z = 1.3 * t;
    const rebound = this.deathTime - 0.52;
    this.pose.position.y = -(this.altitude - 0.45) * t * t + bounce(rebound, 0.18, 0.16);
  }

  dispose() {}
}
