import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { SeededRandom, TICK_RATE } from "../sim/core";
import type { RiverShape } from "./terrain";
import {
  fireTexture,
  glowTexture,
  puffTexture,
  markTexture,
  haloTexture,
  tailTexture,
  windTexture,
  blastTexture,
} from "./fxTextures";

/**
 * Эффекты боя. Только показ: всё, что здесь происходит, уже случилось в симуляции.
 * Частицы, снаряды, кольца и пятна берутся из заранее созданных пулов, поэтому за матч
 * ничего не копится и число вызовов отрисовки не растёт с количеством эффектов.
 */

const random = new SeededRandom(769);
const rand = (min: number, max: number) => min + random.next() * (max - min);

/** Пул частиц в одном InstancedMesh. glow — светящиеся (сложение цветов), иначе — дым и пыль. */
export class Particles {
  readonly mesh: THREE.InstancedMesh;
  private readonly capacity: number;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly spin: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size: Float32Array;
  private readonly grow: Float32Array;
  private readonly gravity: Float32Array;
  private readonly drag: Float32Array;
  private readonly colors: THREE.Color[] = [];
  private next = 0;
  private alive = 0;
  private readonly dummy = new THREE.Object3D();
  private readonly tint = new THREE.Color();
  private readonly velocity = new THREE.Vector3();
  private readonly inverse = new THREE.Quaternion();

  constructor(
    scene: THREE.Scene,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    capacity: number,
    private readonly glow: boolean,
    /** Плоские спрайты лицом к камере: светящиеся вытягиваются по скорости. */
    private readonly camera?: THREE.Camera,
  ) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = glow ? 5 : 1;
    const f = (n: number) => new Float32Array(capacity * n);
    this.pos = f(3);
    this.vel = f(3);
    this.spin = f(1);
    this.life = f(1);
    this.maxLife = f(1);
    this.size = f(1);
    this.grow = f(1);
    this.gravity = f(1);
    this.drag = f(1);
    for (let i = 0; i < capacity; i++) this.colors.push(new THREE.Color());
    this.mesh.setColorAt(0, this.tint);
    scene.add(this.mesh);
  }

  spawn(
    p: THREE.Vector3,
    v: THREE.Vector3,
    color: THREE.ColorRepresentation,
    life: number,
    size: number,
    { grow = 0, gravity = 0, drag = 0 } = {},
  ) {
    // Если пул заполнен, заменяем самую старую частицу.
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.alive = Math.min(this.capacity, this.alive + 1);
    p.toArray(this.pos, i * 3);
    v.toArray(this.vel, i * 3);
    this.spin[i] = rand(-6, 6);
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
    this.gravity[i] = gravity;
    this.drag[i] = drag;
    this.colors[i]!.set(color);
  }

  update(dt: number) {
    const m = this.mesh;
    let n = 0;
    if (!this.alive) {
      m.count = 0;
      return;
    }
    if (this.camera && this.glow) this.inverse.copy(this.camera.quaternion).invert();
    let anyAlive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      if (this.life[i]! <= 0) continue;
      anyAlive++;
      const k = i * 3;
      const solid = !this.camera;
      const floor = solid ? this.size[i]! * 0.23 : 0.04;
      const resting = solid && this.pos[k + 1]! <= floor + 0.001 && this.vel[k + 1] === 0;
      if (!resting) {
        const damp = Math.exp(-this.drag[i]! * dt);
        this.vel[k]! *= damp;
        this.vel[k + 2]! *= damp;
        this.pos[k]! += this.vel[k]! * dt;
        this.pos[k + 2]! += this.vel[k + 2]! * dt;
        const gravity = this.gravity[i]!;
        this.pos[k + 1]! += (this.vel[k + 1]! - gravity * dt * 0.5) * dt;
        this.vel[k + 1] = this.vel[k + 1]! * damp - gravity * dt;
        if (gravity > 0 && this.pos[k + 1]! < floor) {
          this.pos[k + 1] = floor;
          const rebound = Math.abs(this.vel[k + 1]!) * 0.32;
          this.vel[k + 1] = rebound > 1 ? rebound : 0;
          this.vel[k]! *= 0.54;
          this.vel[k + 2]! *= 0.54;
        }
      }
      const t = 1 - this.life[i]! / this.maxLife[i]!;
      // Камни лежат неподвижно и уменьшаются только в конце.
      const fade = solid ? Math.min(1, this.life[i]! / 0.65) : this.glow ? 1 : 1 - t * t;
      const scale = this.size[i]! * (1 + this.grow[i]! * t) * fade;
      const d = this.dummy;
      d.position.set(this.pos[k]!, this.pos[k + 1]!, this.pos[k + 2]!);
      if (this.camera) {
        d.quaternion.copy(this.camera.quaternion);
        if (this.glow) {
          // Искра летит штрихом: вытянута вдоль своей скорости на экране.
          const v = this.velocity.set(this.vel[k]!, this.vel[k + 1]!, this.vel[k + 2]!);
          v.applyQuaternion(this.inverse);
          const speed = Math.hypot(v.x, v.y);
          d.rotateZ(Math.atan2(v.y, v.x));
          d.scale.set(Math.max(0.001, scale * (1 + speed * 0.12)), Math.max(0.001, scale), 1);
        } else {
          d.rotateZ(this.spin[i]! * (0.3 + t * 0.4));
          d.scale.setScalar(Math.max(0.001, scale));
        }
      } else {
        const roll = resting ? 0 : this.spin[i]! * (this.maxLife[i]! - this.life[i]!);
        d.rotation.set(roll, this.spin[i]!, roll * 0.7);
        if (resting) d.position.y *= fade;
        d.scale.setScalar(Math.max(0.001, scale));
      }
      d.updateMatrix();
      m.setMatrixAt(n, d.matrix);
      this.tint.copy(this.colors[i]!);
      if (this.glow) this.tint.multiplyScalar(1 - t);
      m.setColorAt(n, this.tint);
      n++;
    }
    this.alive = anyAlive;
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}

/** Плоские объекты на земле с собственной прозрачностью: ударные волны и следы ожога. */
class Decals {
  private readonly items: {
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    start: number;
    duration: number;
    from: number;
    to: number;
    opacity: number;
  }[] = [];
  private next = 0;

  constructor(
    scene: THREE.Scene,
    geometry: THREE.BufferGeometry,
    count: number,
    additive: boolean,
    y: number,
    private readonly map?: THREE.Texture,
  ) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          map: map ?? null,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
          side: THREE.FrontSide,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = y;
      mesh.visible = false;
      mesh.renderOrder = additive ? 4 : 0;
      scene.add(mesh);
      this.items.push({ mesh, start: 0, duration: 1, from: 1, to: 1, opacity: 1 });
    }
  }

  show(
    pos: THREE.Vector3,
    color: THREE.ColorRepresentation,
    opacity: number,
    duration: number,
    from: number,
    to: number,
    now: number,
  ) {
    const item = this.items[this.next]!;
    this.next = (this.next + 1) % this.items.length;
    Object.assign(item, { start: now, duration, from, to, opacity });
    item.mesh.position.x = pos.x;
    item.mesh.position.z = pos.z;
    item.mesh.material.color.set(color);
    item.mesh.visible = true;
  }

  update(now: number, calm: boolean) {
    for (const item of this.items) {
      if (!item.mesh.visible) continue;
      const t = Math.max(0, now - item.start) / item.duration;
      if (t >= 1) {
        item.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - t) ** 3;
      item.mesh.scale.setScalar(item.from + (item.to - item.from) * ease);
      item.mesh.material.opacity =
        Math.min(calm ? 0.24 : 1, item.opacity) * (1 - t) ** (this.map ? 0.8 : 1.5);
    }
  }
}

/** Следы одного вида рисуются вместе, независимо от числа големов на поле. */
class Marks {
  private readonly mesh: THREE.InstancedMesh;
  private readonly opacity: THREE.InstancedBufferAttribute;
  private readonly slots: { matrix: THREE.Matrix4; end: number }[];
  private next = 0;
  constructor(
    scene: THREE.Scene,
    private readonly foot: boolean,
    count: number,
    private readonly lifetime: number,
  ) {
    const geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.opacity = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    geometry.setAttribute("strength", this.opacity);
    this.mesh = new THREE.InstancedMesh(
      geometry,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { stamp: { value: markTexture(foot) } },
        vertexShader: `
        attribute float strength;
        varying float alpha;
        varying vec2 coords;
        void main() {
          coords = uv;
          alpha = strength;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.);
        }`,
        fragmentShader: `
        uniform sampler2D stamp;
        varying float alpha;
        varying vec2 coords;
        void main(){
          gl_FragColor = texture2D(stamp,coords);
          gl_FragColor.a *= alpha;
          #include <colorspace_fragment>
        }`,
      }),
      count,
    );
    this.slots = Array.from({ length: count }, () => ({ matrix: new THREE.Matrix4(), end: 0 }));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  show(x: number, z: number, radius: number, yaw: number, now: number) {
    const item = this.slots[this.next]!;
    this.next = (this.next + 1) % this.slots.length;
    item.end = now + this.lifetime;
    item.matrix.makeRotationY(yaw).scale(this.scale.setScalar(radius)).setPosition(x, 0.023, z);
  }
  private readonly scale = new THREE.Vector3();

  update(now: number) {
    let n = 0;
    for (const slot of this.slots) {
      if (slot.end <= now) continue;
      this.mesh.setMatrixAt(n, slot.matrix);
      this.opacity.setX(
        n++,
        this.foot
          ? 0.72 * THREE.MathUtils.smoothstep((slot.end - now) / this.lifetime, 0, 0.9)
          : 0.96 * THREE.MathUtils.smoothstep(slot.end - now, 0, 1700),
      );
    }
    this.mesh.count = n;
    if (n) this.mesh.instanceMatrix.needsUpdate = this.opacity.needsUpdate = true;
  }
}

/** Рунный круг: два кольца и знаки между ними, белым по прозрачному. */
function runeTexture() {
  const size = 256,
    c = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.strokeStyle = "white";
  g.lineCap = "round";
  g.shadowColor = "white";
  g.shadowBlur = 6;
  for (const [r, w] of [
    [120, 5],
    [96, 3],
    [60, 2],
  ] as const) {
    g.lineWidth = w;
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.stroke();
  }
  // Восемь простых знаков между кольцами.
  const glyphs = [
    "M-6 -8 L6 8 M6 -8 L-6 8",
    "M0 -9 V9 M0 -2 L7 -8",
    "M-6 9 V-9 L6 0 L-6 0",
    "M-7 -7 H7 L-7 7 H7",
    "M0 -9 L7 0 L0 9 L-7 0Z",
    "M-6 -9 V9 M-6 0 L6 -9 M-6 0 L6 9",
    "M0 -9 V9 M-7 -3 H7",
    "M-6 -9 L0 9 L6 -9",
  ];
  g.lineWidth = 3;
  glyphs.forEach((d, i) => {
    const a = (i / glyphs.length) * Math.PI * 2;
    g.save();
    g.translate(c + Math.cos(a) * 108, c + Math.sin(a) * 108);
    g.rotate(a + Math.PI / 2);
    g.scale(0.75, 0.75);
    g.stroke(new Path2D(d));
    g.restore();
  });
  // Звезда внутри.
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i <= 6; i++) {
    const a = (i * 2 * Math.PI * 2) / 6 - Math.PI / 2;
    const x = c + Math.cos(a) * 60,
      y = c + Math.sin(a) * 60;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.stroke();
  return new THREE.CanvasTexture(canvas);
}

interface Rune {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  start: number;
  radius: number;
}

const WHITE = new THREE.Color(1, 1, 1);

export type ProjectileKind = "bolt" | "arrow" | "orb" | "rune" | "wind";

interface Flight {
  kind: ProjectileKind;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Начало и длительность полёта в тиках. */
  start: number;
  duration: number;
  previous: THREE.Vector3;
  arc: number;
  trail: number;
  color: THREE.Color;
  follow?: () => THREE.Vector3 | undefined;
}

interface Meteor {
  group: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  duration: number;
}

interface Floater {
  el: HTMLSpanElement;
  pos: THREE.Vector3;
  start: number;
}

const FLOATER_MS = 650;

export class Effects {
  private readonly glow: Particles;
  private readonly smokePool: Particles;
  private readonly debrisPool: Particles;
  private readonly rings: Decals;
  private readonly waves: Decals;
  private readonly shadows: THREE.InstancedMesh;
  private readonly scorches: Marks;
  private readonly footprints: Marks;
  private readonly shards: Particles;
  private readonly bolts: THREE.InstancedMesh;
  private readonly orbs: THREE.InstancedMesh;
  /** Ореол вокруг магических зарядов и хвост-комета за каждым снарядом. */
  private readonly halos: THREE.InstancedMesh;
  private readonly winds: THREE.InstancedMesh;
  private readonly tails: THREE.InstancedMesh;
  private readonly basis = new THREE.Matrix4();
  private readonly axisX = new THREE.Vector3();
  private readonly axisZ = new THREE.Vector3();
  private readonly toCamera = new THREE.Vector3();
  private readonly heading = new THREE.Vector3();
  private readonly flights: Flight[] = [];
  private readonly freeFlights: Flight[] = Array.from({ length: 96 }, () => ({
    kind: "bolt",
    from: new THREE.Vector3(),
    to: new THREE.Vector3(),
    start: 0,
    duration: 0,
    previous: new THREE.Vector3(),
    arc: 0,
    trail: 0,
    color: new THREE.Color(),
  }));
  private readonly runes: Rune[] = [];
  private readonly slashes: {
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    start: number;
    yaw: number;
    size: number;
  }[] = [];
  private nextSlash = 0;
  private nextRune = 0;
  private readonly meteors: Meteor[] = [];
  private readonly meteorPool: Meteor[] = [];
  private readonly flash = new THREE.PointLight(0xffa040, 0, 12, 1.6);
  private flashStart = -1e9;
  private flashPower = 0;
  private trauma = 0;
  private readonly motion =
    typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : undefined;
  get calm() {
    return !!this.motion?.matches;
  }
  readonly shakeOffset = new THREE.Vector3();
  private readonly floaters: Floater[] = [];
  private readonly layer?: HTMLDivElement;
  private readonly dummy = new THREE.Object3D();
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly tmp3 = new THREE.Vector3();
  private readonly tint = new THREE.Color();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly canvas?: HTMLCanvasElement,
  ) {
    // Свечение — спрайт со «звёздочкой» вдвое шире прежнего шарика: яркое ядро того же размера.
    this.glow = new Particles(
      scene,
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        map: glowTexture(),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      1100,
      true,
      camera,
    );
    // Дым и пыль — нарисованные облачка с чёткой кромкой.
    this.smokePool = new Particles(
      scene,
      new THREE.PlaneGeometry(1.5, 1.5),
      // Без освещения цвета темнее, чем у прежних освещённых шариков: подсвечиваем.
      new THREE.MeshBasicMaterial({
        map: puffTexture(),
        alphaTest: 0.5,
        color: new THREE.Color(1.45, 1.45, 1.45),
      }),
      500,
      false,
      camera,
    );
    this.debrisPool = new Particles(
      scene,
      new THREE.BoxGeometry(0.5, 0.5, 0.5),
      new THREE.MeshLambertMaterial(),
      200,
      false,
    );
    this.debrisPool.mesh.castShadow = true;
    this.rings = new Decals(scene, new THREE.RingGeometry(0.82, 1, 48), 28, true, 0.09);
    this.waves = new Decals(scene, new THREE.PlaneGeometry(2, 2), 6, true, 0.1, blastTexture());
    this.scorches = new Marks(scene, false, 12, 7800);
    this.footprints = new Marks(scene, true, 36, 4800);
    this.shards = new Particles(
      scene,
      new THREE.OctahedronGeometry(0.28).scale(0.68, 1.65, 0.84),
      new THREE.MeshBasicMaterial(),
      64,
      false,
    );

    // Болт: древко и наконечник, вдоль +Z. Цвета в вершинах — один вызов на все болты.
    const paint = (g: THREE.BufferGeometry, hex: number) => {
      const c = new THREE.Color(hex);
      const n = g.getAttribute("position").count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) c.toArray(a, i * 3);
      g.setAttribute("color", new THREE.BufferAttribute(a, 3));
      return g;
    };
    const shaft = paint(
      new THREE.CylinderGeometry(0.035, 0.035, 0.8, 5).rotateX(Math.PI / 2),
      0xb07a3e,
    );
    const tip = paint(
      new THREE.ConeGeometry(0.08, 0.22, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5),
      0xd8dde6,
    );
    const fletch = paint(new THREE.BoxGeometry(0.2, 0.03, 0.2).translate(0, 0, -0.34), 0xffffff);
    this.bolts = new THREE.InstancedMesh(
      mergeGeometries([shaft.toNonIndexed(), tip.toNonIndexed(), fletch.toNonIndexed()])!,
      new THREE.MeshBasicMaterial({ vertexColors: true }),
      64,
    );
    // Ядро заряда — плотное, не складывается с фоном: на светлой траве не выцветает в белое.
    this.orbs = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.26, 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      48,
    );
    // Обычное смешивание, а не сложение: на яркой траве цвет остаётся сочным, а не белеет.
    const glowing = (map: THREE.Texture) =>
      new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      });
    this.halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), glowing(haloTexture()), 48);
    this.halos.setColorAt(0, WHITE);
    // Хвост: голова в начале координат, тянется по −Y.
    this.tails = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).translate(0, -0.5, 0),
      glowing(tailTexture()),
      this.freeFlights.length,
    );
    this.tails.setColorAt(0, WHITE);
    this.winds = new THREE.InstancedMesh(
      this.tails.geometry,
      glowing(windTexture()),
      this.freeFlights.length,
    );
    this.winds.renderOrder = 4;
    for (const m of [this.halos, this.tails]) m.renderOrder = 3;
    // Цвет у каждого заряда свой: заводим буфер цветов до первой отрисовки.
    this.orbs.setColorAt(0, WHITE);
    this.shadows = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x160e18,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
      this.freeFlights.length,
    );
    for (const m of [this.bolts, this.orbs, this.halos, this.tails, this.winds, this.shadows]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
    }
    const runeMap = runeTexture();
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({
          map: runeMap,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      mesh.visible = false;
      mesh.renderOrder = 4;
      scene.add(mesh);
      this.runes.push({ mesh, start: 0, radius: 1 });
    }
    // След меча: дуга перед бойцом, центр дуги смотрит вперёд (+Z).
    const arc = new THREE.RingGeometry(0.55, 1, 28, 1, -Math.PI / 2 - 1.1, 2.2).rotateX(
      -Math.PI / 2,
    );
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(
        arc,
        new THREE.MeshBasicMaterial({
          color: 0xfff1c4,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      mesh.visible = false;
      mesh.renderOrder = 5;
      scene.add(mesh);
      this.slashes.push({ mesh, start: 0, yaw: 0, size: 1 });
    }
    this.flash.position.set(0, -50, 0);
    scene.add(this.flash);

    if (canvas && typeof document !== "undefined") {
      this.layer = document.createElement("div");
      this.layer.className = "floaters";
      canvas.after(this.layer);
    }
  }

  // ---------- Снаряды ----------

  projectile(
    kind: ProjectileKind,
    from: THREE.Vector3,
    to: THREE.Vector3,
    firedAt: number,
    impactAt: number,
    color: THREE.ColorRepresentation,
    follow: () => THREE.Vector3 | undefined,
  ) {
    const distance = from.distanceTo(to);
    const f = this.freeFlights.pop();
    if (!f) return;
    f.kind = kind;
    f.from.copy(from);
    f.previous.copy(from);
    f.to.copy(to);
    f.start = firedAt;
    f.duration = impactAt - firedAt;
    f.trail = 0;
    f.arc = kind === "bolt" || kind === "arrow" ? Math.min(0.3, distance * 0.045) : 0;
    f.follow = follow;
    f.color.set(color);
    this.flights.push(f);
  }

  private flightPoint(f: Flight, t: number, out: THREE.Vector3) {
    return out.lerpVectors(f.from, f.to, t).setY(out.y + f.arc * 4 * t * (1 - t));
  }

  private updateFlights(now: number, tick: number) {
    let bolts = 0,
      orbs = 0,
      halos = 0,
      tails = 0,
      winds = 0,
      shadows = 0;
    this.camera.getWorldDirection(this.toCamera).negate();
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]!;
      const target = f.follow?.();
      if (target) f.to.copy(target);
      const t = Math.max(0, tick - f.start) / f.duration;
      if (!target || t >= 1) {
        const last = this.flights.pop()!;
        if (i < this.flights.length) this.flights[i] = last;
        f.follow = undefined;
        this.freeFlights.push(f);
        continue;
      }
      const p = this.flightPoint(f, t, this.tmp);
      // Один вектор для носа и хвоста, с учётом движения цели между кадрами.
      const dir = this.heading.subVectors(p, f.previous);
      if (dir.lengthSq() < 1e-8) {
        dir.subVectors(f.to, f.from);
        dir.y += 4 * f.arc * (1 - 2 * t);
      }
      f.previous.copy(p);
      const d = this.dummy;
      const wind = f.kind === "wind";
      const magic = wind || f.kind === "orb" || f.kind === "rune";
      d.position.set(p.x, 0.075, p.z);
      d.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
      d.scale.set(magic ? 0.34 : 0.19, 1, magic ? 0.4 : 0.58);
      d.updateMatrix();
      this.shadows.setMatrixAt(shadows++, d.matrix);
      d.position.copy(p);
      d.lookAt(this.tmp2.copy(p).add(dir));
      // Редкие искорки вдоль пути у магических зарядов; основной след — хвост-комета.
      if (!this.calm && magic) {
        for (; f.trail <= t; f.trail += 1 / 14) {
          const life = 0.3 - ((t - f.trail) * f.duration) / TICK_RATE;
          if (life > 0)
            this.glow.spawn(
              this.flightPoint(f, f.trail, this.tmp2),
              this.tmp3.set(rand(-0.4, 0.4), rand(0, 0.6), rand(-0.4, 0.4)),
              f.color,
              life,
              0.22,
              { grow: -0.9 },
            );
        }
      }
      const rune = f.kind === "rune";

      // Хвост вдоль скорости, развёрнут плоскостью к камере.
      if (tails < this.tails.instanceMatrix.count) {
        if (dir.lengthSq() > 1e-8) {
          dir.normalize();
          this.axisX.crossVectors(dir, this.toCamera);
          if (this.axisX.lengthSq() > 1e-6) {
            this.axisX.normalize();
            this.axisZ.crossVectors(this.axisX, dir);
            // Хвост растёт в начале полёта, чтобы не торчать из башни или арбалета.
            const grow = Math.min(1, t * 6);
            const length = Math.min(
              p.distanceTo(f.from),
              (wind ? 3.2 : rune ? 2.4 : magic ? 2.1 : 2.65) * grow,
            );
            const width = wind ? 1.62 : magic ? (rune ? 0.85 : 0.95) : 0.22;
            this.basis.makeBasis(
              this.axisX.multiplyScalar(width),
              dir.multiplyScalar(length),
              this.axisZ,
            );
            this.basis.setPosition(p);
            if (wind) this.winds.setMatrixAt(winds++, this.basis);
            else {
              this.tails.setMatrixAt(tails, this.basis);
              this.tails.setColorAt(tails++, magic ? f.color : this.tint.setRGB(1, 0.95, 0.8));
            }
          }
        }
      }
      if (magic) {
        const pulse = 1 + 0.12 * Math.sin(now / 45);
        d.scale.setScalar((wind ? 2.3 : rune ? 1.35 : 1.6) * pulse);
        d.updateMatrix();
        if (orbs < this.orbs.instanceMatrix.count) {
          this.orbs.setColorAt(orbs, this.tint.copy(f.color).lerp(WHITE, wind ? 0.08 : 0.3));
          this.orbs.setMatrixAt(orbs++, d.matrix);
        }
        if (halos < this.halos.instanceMatrix.count) {
          d.quaternion.copy(this.camera.quaternion);
          d.scale.setScalar((wind ? 3.25 : rune ? 2.1 : 2.4) * pulse);
          d.updateMatrix();
          this.halos.setColorAt(halos, this.tint.copy(f.color).multiplyScalar(1.1));
          this.halos.setMatrixAt(halos++, d.matrix);
        }
      } else {
        // Точка полёта — нос стрелы. Древко остаётся позади.
        const scale = Math.min(f.kind === "arrow" ? 2.2 : 2, p.distanceTo(f.from));
        d.scale.setScalar(scale);
        d.translateZ(-0.61 * scale);
        d.updateMatrix();
        if (bolts < this.bolts.instanceMatrix.count) this.bolts.setMatrixAt(bolts++, d.matrix);
      }
    }
    this.shadows.count = shadows;
    if (shadows) this.shadows.instanceMatrix.needsUpdate = true;
    this.bolts.count = bolts;
    this.orbs.count = orbs;
    this.halos.count = halos;
    this.winds.count = winds;
    this.tails.count = tails;
    for (const m of [this.bolts, this.orbs, this.halos, this.tails, this.winds]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  // ---------- Готовые эффекты ----------

  /** Искры удара. */
  sparks(pos: THREE.Vector3, color: THREE.ColorRepresentation = 0xfff0b0, count = 8, power = 4) {
    if (!this.calm) this.glow.spawn(pos, this.tmp2.set(0, 0, 0), color, 0.22, 1.1, { grow: -0.8 });
    for (let i = 0; i < count; i++) {
      const v = this.tmp2
        .set(rand(-1, 1), rand(0.2, 1.2), rand(-1, 1))
        .normalize()
        .multiplyScalar(rand(0.75, 1.6) * power);
      this.glow.spawn(pos, v, color, rand(0.26, 0.46), rand(0.2, 0.4), { gravity: 6, drag: 3 });
    }
  }

  /** Облачко пыли у земли (появление бойца, шаг голема). */
  dust(pos: THREE.Vector3, count = 10, radius = 0.8, color: THREE.ColorRepresentation = 0xd9c7a0) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
      const p = this.tmp.set(
        pos.x + Math.cos(a) * radius * 0.3,
        0.2,
        pos.z + Math.sin(a) * radius * 0.3,
      );
      const v = this.tmp2
        .set(Math.cos(a), rand(0.2, 0.6), Math.sin(a))
        .multiplyScalar(radius * rand(1.6, 2.6));
      this.smokePool.spawn(p, v, color, rand(0.45, 0.7), rand(0.35, 0.55), {
        drag: 3.5,
        grow: 0.8,
      });
    }
  }

  /** Клуб дыма (смерть бойца). */
  puff(pos: THREE.Vector3, count = 9, color: THREE.ColorRepresentation = 0xc9ced8) {
    for (let i = 0; i < count; i++) {
      const p = this.tmp.set(rand(-0.4, 0.4), rand(0, 0.8), rand(-0.4, 0.4)).add(pos);
      const v = this.tmp2.set(rand(-0.6, 0.6), rand(0.8, 1.6), rand(-0.6, 0.6));
      this.smokePool.spawn(p, v, color, rand(0.6, 0.9), rand(0.4, 0.65), { drag: 2, grow: 1.2 });
    }
  }

  /** Появление бойца или здания: кольцо цвета стороны, золотая волна и искры вверх. */
  summon(pos: THREE.Vector3, side: "player" | "enemy", now: number, radius = 1.1) {
    const ground = this.tmp3.copy(pos).setY(0);
    this.rings.show(
      ground,
      side === "player" ? 0x5aa8ff : 0xff6a55,
      this.calm ? 0.3 : 0.95,
      520,
      radius * 0.3,
      radius * 1.4,
      now,
    );
    this.rings.show(ground, 0xffe7a0, this.calm ? 0.2 : 0.8, 360, radius * 0.1, radius, now);
    if (!this.calm) this.sparks(ground.setY(0.3), side === "player" ? 0xbfe0ff : 0xffd0c0, 10, 3);
    const rune = this.runes[this.nextRune]!;
    this.nextRune = (this.nextRune + 1) % this.runes.length;
    rune.mesh.position.set(ground.x, 0.06, ground.z);
    rune.mesh.material.color.set(side === "player" ? 0x7fc0ff : 0xff8a70);
    rune.mesh.visible = true;
    rune.start = now;
    rune.radius = radius * 1.15;
  }

  /** Пыль из-под ног идущего бойца. heavy — шаг голема со следом на земле. */
  footstep(
    pos: THREE.Vector3,
    size: number,
    now: number,
    heavy: boolean,
    yaw: number,
    foot: number,
    river: RiverShape,
  ) {
    const near = Math.abs(pos.z - river.center);
    if (near < river.half + 0.45) {
      const bridge = river.bridges.find((b) => pos.x >= b.x0 && pos.x <= b.x1);
      // Вода брызжет у опоры, а не из середины сухого настила.
      const x = bridge ? (foot < 0 ? bridge.x0 - 0.16 : bridge.x1 + 0.16) : pos.x;
      const z = THREE.MathUtils.clamp(
        pos.z,
        river.center - river.half * 0.78,
        river.center + river.half * 0.78,
      );
      for (let i = 0; i < (heavy ? 6 : 3); i++) {
        this.glow.spawn(
          this.tmp.set(x, 0, z),
          this.tmp2.set(rand(-1, 1), rand(2, 3.4), rand(-0.8, 0.8)),
          0x97edff,
          0.4,
          rand(0.1, 0.21),
          { gravity: 15 },
        );
      }
      return;
    }
    if (heavy)
      this.footprints.show(
        pos.x + Math.cos(yaw) * foot * 0.32,
        pos.z - Math.sin(yaw) * foot * 0.32,
        0.44,
        yaw,
        now,
      );
    for (let i = 0; i < (heavy ? 3 : 2); i++) {
      const a = rand(0, Math.PI * 2);
      const p = this.tmp.set(
        pos.x + Math.cos(a) * 0.15 * size,
        0.12,
        pos.z + Math.sin(a) * 0.15 * size,
      );
      const v = this.tmp2.set(Math.cos(a) * 0.5 * size, rand(0.2, 0.5), Math.sin(a) * 0.5 * size);
      this.smokePool.spawn(p, v, 0xd6c49c, rand(0.35, 0.55), rand(0.12, 0.2) * size, {
        drag: 3,
        grow: 1.2,
      });
    }
  }

  /** Укус: две короткие сходящиеся засечки вместо круглой вспышки. */
  bite(pos: THREE.Vector3) {
    for (let i = 0; i < 4; i++) {
      const sign = i % 2 ? 1 : -1;
      const x = i < 2 ? -0.21 : 0.21;
      const p = this.tmp.set(pos.x + x, pos.y + 0.5 * sign, pos.z - 0.24 * sign);
      const v = this.tmp2.set(0, -sign * 2.8, sign * 1.4);
      this.glow.spawn(p, v, 0xff674d, 0.26, 0.42);
    }
  }

  /** Узкий сноп щепок вдоль движения болта. */
  splinters(pos: THREE.Vector3, from: THREE.Vector3) {
    const dir = this.tmp3.subVectors(pos, from).normalize();
    for (let i = 0; i < 6; i++) {
      const v = this.tmp2
        .set(rand(-0.9, 0.9), rand(1, 2.8), rand(-0.9, 0.9))
        .addScaledVector(dir, rand(2, 5));
      this.glow.spawn(pos, v, i % 2 ? 0xff932e : 0xffe6ab, 0.36, 0.34, { gravity: 9 });
    }
  }

  /** Две встречные дуги закручивают мятный порыв. */
  gust(pos: THREE.Vector3, yaw: number, now: number) {
    this.slash(pos, yaw, now, 1.62, 0x5bffcf);
    this.slash(pos, yaw + Math.PI, now, 1.28, 0x9affff);
    this.sparks(pos, 0x80efde, 6, 3);
  }

  /** Сначала разлетаются грани кристалла над крышей, затем падают на землю. */
  shatter(top: THREE.Vector3, color: THREE.ColorRepresentation, king: boolean) {
    for (let i = 0; i < (king ? 14 : 10); i++) {
      const a = i * 2.4;
      const speed = rand(3.8, 7.5);
      this.shards.spawn(
        top,
        this.tmp2.set(Math.cos(a) * speed, rand(0.5, 5), Math.sin(a) * speed),
        i % 4 ? color : 0xe8faff,
        rand(3, 4.5),
        rand(0.95, 1.65),
        { gravity: 16, drag: 0.5 },
      );
    }
    if (!this.calm) this.sparks(top, color, 14, 6);
  }

  /** Душа погибшего: светлые огоньки цвета стороны медленно уходят вверх. */
  soul(pos: THREE.Vector3, side: "player" | "enemy") {
    const color = side === "player" ? 0x8cc4ff : 0xffa08c;
    for (let i = 0; i < 12; i++) {
      const p = this.tmp.set(pos.x + rand(-0.3, 0.3), rand(0.5, 1.4), pos.z + rand(-0.3, 0.3));
      const v = this.tmp2.set(rand(-0.25, 0.25), rand(1.2, 2.4), rand(-0.25, 0.25));
      this.glow.spawn(p, v, i < 4 ? 0xfff6e0 : color, rand(0.7, 1.1), rand(0.08, 0.17), {
        drag: 0.6,
      });
    }
  }

  /** Дым и огонь над раненой башней. ratio — доля HP. Вызывается каждый кадр. */
  smolder(top: THREE.Vector3, ratio: number, width: number, dt: number) {
    if (ratio > 0.6 || ratio <= 0) return;
    const heat = 1 - ratio / 0.6;
    if (random.next() < (2.5 + heat * 8) * dt) {
      const p = this.tmp.set(
        top.x + rand(-0.35, 0.35) * width,
        top.y + rand(-0.4, 0.1),
        top.z + rand(-0.35, 0.35) * width,
      );
      const v = this.tmp2.set(rand(0.3, 0.6), rand(0.8, 1.3), rand(-0.15, 0.15));
      const grey = heat > 0.5 ? 0x9a948e : 0xc4bfb8;
      this.smokePool.spawn(p, v, grey, rand(1.6, 2.4), rand(0.14, 0.24), { drag: 0.3, grow: 4 });
    }
    if (ratio > 0.3) return;
    if (random.next() < 22 * dt) {
      const p = this.tmp.set(
        top.x + rand(-0.3, 0.3) * width,
        top.y + rand(-0.3, 0.2),
        top.z + rand(-0.3, 0.3) * width,
      );
      const v = this.tmp2.set(rand(-0.2, 0.2), rand(1, 2), rand(-0.2, 0.2));
      const color = random.next() < 0.5 ? 0xff7a26 : 0xffc04a;
      this.glow.spawn(p, v, color, rand(0.35, 0.55), rand(0.26, 0.42), { drag: 1 });
    }
  }

  /** Вспышка у бойницы при выстреле башни или здания. */
  muzzle(pos: THREE.Vector3, color: THREE.ColorRepresentation = 0xfff0c0) {
    for (let i = 0; i < 5; i++) {
      const v = this.tmp2.set(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).multiplyScalar(1.4);
      this.glow.spawn(pos, v, color, rand(0.18, 0.3), rand(0.2, 0.36), { drag: 4 });
    }
  }

  /** Взмах оружия: светлая дуга проносится перед бойцом. yaw — куда он смотрит. */
  slash(
    pos: THREE.Vector3,
    yaw: number,
    now: number,
    size = 1,
    color: THREE.ColorRepresentation = 0xfff1c4,
  ) {
    const item = this.slashes[this.nextSlash]!;
    this.nextSlash = (this.nextSlash + 1) % this.slashes.length;
    Object.assign(item, { start: now, yaw, size });
    item.mesh.position.copy(pos);
    item.mesh.material.color.set(color);
    item.mesh.visible = true;
  }

  /** Ударная волна по земле. */
  shockwave(
    pos: THREE.Vector3,
    radius: number,
    now: number,
    color: THREE.ColorRepresentation = 0xfff1c8,
  ) {
    this.rings.show(pos, color, this.calm ? 0.24 : 0.95, 560, radius * 0.2, radius, now);
  }

  /** Порыв от каждого крыла раздвигает две струйки пыли. */
  downwash(pos: THREE.Vector3, yaw: number) {
    if (this.calm) return;
    for (let i = 0; i < 6; i++) {
      const sign = i % 2 ? -1 : 1;
      const x = Math.cos(yaw) * sign,
        z = -Math.sin(yaw) * sign;
      const p = this.tmp.set(
        pos.x + x * 0.7 + rand(-0.22, 0.22),
        0.14,
        pos.z + z * 0.7 + rand(-0.22, 0.22),
      );
      this.smokePool.spawn(
        p,
        this.tmp2.set(x * 4, rand(0.6, 1.2), z * 4),
        0xe3cb94,
        0.46,
        rand(0.2, 0.34),
        { drag: 2, grow: 0.8 },
      );
    }
  }

  slam(pos: THREE.Vector3) {
    this.puff(pos, 4, 0xd9c9aa);
    this.debris(pos, 2, 0.5, 0x948879, true);
  }

  /** Выброс по окружности с торможением и оседанием к земле. */
  private dustRing(pos: THREE.Vector3, life: number, radius: number) {
    const count = this.calm ? 10 : 24;
    for (let i = 0; i < count; i++) {
      const a = (i * 2 * Math.PI) / count,
        x = Math.cos(a),
        z = Math.sin(a);
      const p = this.tmp.set(pos.x + x * radius * 0.26, 0.12, pos.z + z * radius * 0.26);
      const v = this.tmp2.set(x * radius * 1.85, rand(0.9, 2.5), z * radius * 1.85);
      this.smokePool.spawn(
        p,
        v,
        i % 2 ? 0xc6a273 : 0xe7d1ac,
        life * rand(0.84, 1.08),
        rand(0.4, 0.7),
        { drag: 2.4, gravity: 2.2, grow: 0.85 },
      );
    }
  }

  collapse(
    pos: THREE.Vector3,
    top: THREE.Vector3,
    color: THREE.ColorRepresentation,
    king: boolean,
    width: number,
    now: number,
  ) {
    this.shatter(top, color, king);
    this.explosion(pos, king ? 4.3 : 3.5, now, king ? 0.88 : 0.72);
    this.scorch(pos, width * 0.85, now);
    this.debris(pos, king ? 40 : 28, width);
    this.dustRing(pos, 2.65, width * 1.23);
    for (let i = 0; i < 12; i++) {
      const h = i / 12;
      const p = this.tmp.set(pos.x + rand(-0.46, 0.46), 0.36 + h * 1.6, pos.z + rand(-0.46, 0.46));
      const v = this.tmp2.set(rand(0.1, 0.6), 0.5 + h * 2.7, rand(-0.4, 0.2));
      this.smokePool.spawn(p, v, i % 2 ? 0x504752 : 0x7a7070, 2.3 + h * 0.6, 0.76 + h * 0.54, {
        grow: 1.05,
        drag: 0.36,
      });
    }
  }

  /** Взрыв: вспышка, огонь, дым, кольцо, свет и тряска. */
  explosion(pos: THREE.Vector3, radius: number, now: number, collapseShake?: number) {
    const center = this.tmp3.copy(pos).setY(0.42);
    const calm = this.calm;
    // Середину быстро освобождаем: огонь и пыль расходятся вдоль земли.
    for (let i = 0; i < (calm ? 6 : 22); i++) {
      const a = i * 2.4,
        x = Math.cos(a),
        z = Math.sin(a);
      const r = rand(0.1, 0.48) * radius;
      const p = this.tmp.set(pos.x + x * r, 0.42, pos.z + z * r);
      const v = this.tmp2.set(x * radius, rand(1.2, 3), z * radius);
      this.smokePool.spawn(
        p,
        v,
        i % 3 === 0 ? 0xffcf54 : i % 2 ? 0xff8326 : 0xe74e21,
        rand(0.52, 0.84),
        rand(0.82, 1.34),
        { drag: 2 },
      );
      this.smokePool.spawn(
        p,
        this.tmp2.set(x * radius * 1.75, rand(0.6, 1.5), z * radius * 1.75),
        i % 2 ? 0x66515a : 0xa98c79,
        rand(0.72, 1.3),
        rand(0.38, 0.65),
        { drag: 2, gravity: 2, grow: 0.82 },
      );
    }
    const spell = collapseShake === undefined;
    this.waves.show(
      pos,
      0xffffff,
      calm ? 0.18 : 1,
      spell ? 620 : 900,
      radius * 0.35,
      radius * (spell ? 1.46 : 3.05),
      now,
    );
    if (calm) return;
    if (spell)
      this.glow.spawn(center, this.tmp2.set(0, 0, 0), 0xffe885, 0.19, radius * 2.2, { grow: -0.7 });
    this.rings.show(pos, 0xffb239, 0.9, 690, radius * 0.12, radius * (spell ? 1.12 : 1.66), now);
    for (let i = 0; i < 32; i++) {
      const a = i * 2.4;
      const speed = rand(6.5, 13.5);
      const v = this.tmp2.set(Math.cos(a) * speed, rand(2.5, 8), Math.sin(a) * speed);
      this.glow.spawn(center, v, i % 3 ? 0xff6415 : 0xffcc4d, rand(0.95, 1.58), rand(0.37, 0.68), {
        drag: 0.48,
        gravity: 12,
      });
    }
    this.flash.position.set(pos.x, 1.6, pos.z);
    this.flashStart = now;
    this.flashPower = 29 * Math.min(2, radius / 2);
    this.shake(collapseShake ?? 0.42);
  }

  /** Обломки башни. */
  debris(
    pos: THREE.Vector3,
    count: number,
    spread: number,
    color: THREE.ColorRepresentation = 0x8a8f99,
    chip = false,
  ) {
    for (let i = 0; i < count; i++) {
      const a = i * 2.4;
      const r = spread * rand(0.08, 0.42);
      const p = this.tmp.set(
        pos.x + Math.cos(a) * r,
        chip ? 0.2 : rand(0.6, 2.6),
        pos.z + Math.sin(a) * r,
      );
      const speed = rand(1.2, chip ? 2.4 : 4.8);
      const v = this.tmp2.set(Math.cos(a) * speed, rand(2, chip ? 4 : 6), Math.sin(a) * speed);
      this.debrisPool.spawn(
        p,
        v,
        i % 4 === 0 ? 0xb5523c : color,
        chip ? 1.4 : rand(4.5, 6.5),
        chip ? 0.43 : rand(0.5, 1.1),
        {
          gravity: 14,
          drag: 0.5,
        },
      );
    }
  }

  /** Тёмное пятно ожога, медленно исчезает. */
  scorch(pos: THREE.Vector3, radius: number, now: number) {
    this.scorches.show(pos.x, pos.z, radius, rand(0, 6.28), now);
  }

  /** Тряска камеры. Сила складывается и затухает; при «уменьшить движение» выключена. */
  shake(amount: number) {
    if (!this.calm) this.trauma = Math.min(1, this.trauma + amount);
  }

  // ---------- Огненный шар ----------

  private meteorMesh() {
    const group = new THREE.Group();
    const flame = new THREE.Mesh(
      new THREE.PlaneGeometry(3.45, 3.45).translate(0, 0.82, 0),
      new THREE.MeshBasicMaterial({
        map: fireTexture(),
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    flame.renderOrder = 6;
    group.add(flame);
    this.scene.add(group);
    return group;
  }

  /** Огненный шар падает с неба и долетает до точки ровно к моменту взрыва. */
  fireball(target: THREE.Vector3, impactAt: number, duration: number) {
    const m = this.meteorPool.pop() ?? {
      group: this.meteorMesh(),
      from: new THREE.Vector3(),
      to: new THREE.Vector3(),
      start: 0,
      duration: 0,
    };
    m.group.visible = true;
    m.start = impactAt - duration;
    m.duration = duration;
    m.to.copy(target).setY(0.4);
    m.from.copy(m.to).add(this.tmp.set(-5.5, 14, -4));
    m.group.position.copy(m.from);
    this.meteors.push(m);
  }

  private updateMeteors(tick: number) {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i]!;
      const t = Math.min(1, (tick - m.start) / m.duration);
      // Разгон к земле: сначала медленно, потом быстро.
      const e = t * t;
      m.group.position.lerpVectors(m.from, m.to, e);
      // Поворачиваем пламя по проекции траектории на экран.
      const tail = this.tmp
        .subVectors(m.from, m.to)
        .transformDirection(this.camera.matrixWorldInverse);
      m.group.quaternion.copy(this.camera.quaternion);
      m.group.rotateZ(Math.atan2(-tail.x, tail.y));
      m.group.scale.setScalar(this.calm ? 1 : 1 + 0.045 * Math.sin(t * 43));
      const p = m.group.position;
      // Ореол шара и хвост из плотных огненных клубов: жёлтые у шара, дальше красные.
      if (!this.calm) this.glow.spawn(p, this.tmp2.set(0, 0, 0), 0xa8400c, 0.05, 1.8);
      const back = this.tmp3.subVectors(m.from, m.to).normalize();
      for (let k = 0; k < (this.calm ? 1 : 3); k++) {
        const v = this.tmp2.set(rand(-0.5, 0.5), rand(-0.2, 0.5), rand(-0.5, 0.5));
        v.addScaledVector(back, rand(3, 6));
        const color = k === 0 ? 0xffd25a : k === 1 ? 0xff8a24 : 0xe0461a;
        const puff = this.tmp.copy(p).addScaledVector(back, 0.85 + k * 0.92);
        this.smokePool.spawn(puff, v, color, 0.29, 1.45 - k * 0.26, { drag: 4, grow: -0.6 });
      }
      for (let k = 0; k < (this.calm ? 1 : 3); k++) {
        const v = this.tmp2.set(rand(-1, 1), rand(-0.5, 1), rand(-1, 1));
        this.glow.spawn(p, v.addScaledVector(back, 4), 0xc0501a, rand(0.2, 0.35), rand(0.12, 0.2), {
          drag: 2,
        });
      }
      // Редкий дым — чуть позади огня, чтобы не перекрывать его.
      if (random.next() < 0.3)
        this.smokePool.spawn(
          this.tmp2.copy(p).addScaledVector(back, 1.6),
          this.tmp.set(rand(-0.3, 0.3), 0.6, rand(-0.3, 0.3)).addScaledVector(back, 2),
          0x8a817a,
          1,
          0.5,
          { grow: 1.2, drag: 1.5 },
        );
      if (t >= 1) {
        m.group.visible = false;
        this.meteorPool.push(m);
        const last = this.meteors.pop()!;
        if (i < this.meteors.length) this.meteors[i] = last;
      }
    }
  }

  // ---------- Цифры урона ----------

  damage(pos: THREE.Vector3, amount: number, now: number, big = false) {
    if (!this.layer || amount <= 0) return;
    let f = this.floaters.find((x) => now - x.start > FLOATER_MS);
    if (!f) {
      if (this.floaters.length >= 40)
        f = this.floaters.reduce((a, b) => (a.start < b.start ? a : b));
      else {
        const el = document.createElement("span");
        this.layer.append(el);
        f = { el, pos: new THREE.Vector3(), start: 0 };
        this.floaters.push(f);
      }
    }
    f.start = now;
    f.pos.copy(pos).add(new THREE.Vector3(rand(-0.25, 0.25), 0, 0));
    f.el.textContent = String(amount);
    f.el.className = big ? "big" : "";
    f.el.style.display = "";
  }

  private updateFloaters(now: number) {
    if (!this.canvas || !this.floaters.length) return;
    const rect = this.canvas.getBoundingClientRect();
    for (const f of this.floaters) {
      const t = (now - f.start) / FLOATER_MS;
      if (t >= 1) {
        if (f.el.style.display !== "none") f.el.style.display = "none";
        continue;
      }
      const p = this.tmp
        .copy(f.pos)
        .setY(f.pos.y + t * 0.9)
        .project(this.camera);
      const x = rect.left + ((p.x + 1) * rect.width) / 2;
      const y = rect.top + ((1 - p.y) * rect.height) / 2;
      const pop = t < 0.15 ? 0.7 + (t / 0.15) * 0.5 : 1.2 - Math.min(0.2, (t - 0.15) * 0.6);
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${pop.toFixed(3)})`;
      f.el.style.opacity = String(t > 0.6 ? 1 - (t - 0.6) / 0.4 : 1);
    }
  }

  // ---------- Кадр ----------

  update(dt: number, now: number, tick: number) {
    this.updateFlights(now, tick);
    this.updateMeteors(tick);
    (this.glow.mesh.material as THREE.Material).opacity = this.calm ? 0.18 : 1;
    this.glow.update(dt);
    this.smokePool.update(dt);
    this.debrisPool.update(dt);
    this.rings.update(now, this.calm);
    this.waves.update(now, this.calm);
    this.scorches.update(now);
    this.footprints.update(now);
    this.shards.update(dt);
    // Рунный круг: вспыхивает, медленно вращается и гаснет за 0,9 с.
    for (const rune of this.runes) {
      if (!rune.mesh.visible) continue;
      const t = (now - rune.start) / 900;
      if (t >= 1) {
        rune.mesh.visible = false;
        continue;
      }
      rune.mesh.rotation.y = t * 1.2;
      rune.mesh.scale.setScalar(rune.radius * (0.7 + 0.3 * Math.min(1, t * 5)));
      rune.mesh.material.opacity = (this.calm ? 0.28 : 1) * Math.min(1, t * 8) * (1 - t) ** 1.5;
    }
    for (const item of this.slashes) {
      if (!item.mesh.visible) continue;
      const t = Math.max(0, now - item.start) / 280;
      if (t >= 1) {
        item.mesh.visible = false;
        continue;
      }
      const e = 1 - (1 - t) ** 3;
      item.mesh.rotation.y = item.yaw + 0.8 - 1.6 * e;
      item.mesh.scale.setScalar(item.size * (0.85 + 0.25 * e));
      item.mesh.material.opacity = (this.calm ? 0.3 : 0.95) * (1 - t) ** 1.4;
    }
    const ft = (now - this.flashStart) / 470;
    this.flash.intensity = !this.calm && ft < 1 ? this.flashPower * (1 - ft) ** 2 : 0;
    this.trauma = this.calm ? 0 : Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma * 0.55;
    this.shakeOffset.set(rand(-s, s), rand(-s, s) * 0.5, rand(-s, s));
    this.updateFloaters(now);
  }

  /** Сколько эффектов сейчас в полёте (для тестов). */
  get activeFlights() {
    return this.flights.length + this.meteors.length;
  }
}
