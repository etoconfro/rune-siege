import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { glowTexture, puffTexture } from "./fxTextures";

/**
 * Эффекты боя. Только показ: всё, что здесь происходит, уже случилось в симуляции.
 * Частицы, снаряды, кольца и пятна берутся из заранее созданных пулов, поэтому за матч
 * ничего не копится и число вызовов отрисовки не растёт с количеством эффектов.
 */

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Пул частиц в одном InstancedMesh. glow — светящиеся (сложение цветов), иначе — дым и пыль. */
class Particles {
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
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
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
    let anyAlive = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      if (this.life[i]! <= 0) continue;
      anyAlive++;
      const k = i * 3;
      const damp = Math.max(0, 1 - this.drag[i]! * dt);
      this.vel[k]! *= damp;
      this.vel[k + 2]! *= damp;
      this.vel[k + 1] = this.vel[k + 1]! * damp - this.gravity[i]! * dt;
      this.pos[k]! += this.vel[k]! * dt;
      this.pos[k + 1]! += this.vel[k + 1]! * dt;
      this.pos[k + 2]! += this.vel[k + 2]! * dt;
      // Частицы с тяжестью останавливаются на земле: обломки, а не дождь сквозь поле.
      if (this.gravity[i]! > 0 && this.pos[k + 1]! < 0.08) {
        this.pos[k + 1] = 0.08;
        this.vel[k + 1] = Math.abs(this.vel[k + 1]!) * 0.25;
        this.vel[k]! *= 0.6;
        this.vel[k + 2]! *= 0.6;
      }
      const t = 1 - this.life[i]! / this.maxLife[i]!;
      // Светящиеся гаснут цветом, дым и пыль — размером к концу жизни.
      const scale = this.size[i]! * (1 + this.grow[i]! * t) * (this.glow ? 1 : 1 - t * t);
      const d = this.dummy;
      d.position.set(this.pos[k]!, this.pos[k + 1]!, this.pos[k + 2]!);
      if (this.camera) {
        d.quaternion.copy(this.camera.quaternion);
        if (this.glow) {
          // Искра летит штрихом: вытянута вдоль своей скорости на экране.
          const v = this.velocity.set(this.vel[k]!, this.vel[k + 1]!, this.vel[k + 2]!);
          v.applyQuaternion(this.inverse.copy(this.camera.quaternion).invert());
          const speed = Math.hypot(v.x, v.y);
          d.rotateZ(Math.atan2(v.y, v.x));
          d.scale.set(Math.max(0.001, scale * (1 + speed * 0.12)), Math.max(0.001, scale), 1);
        } else {
          d.rotateZ(this.spin[i]! * (0.3 + t * 0.4));
          d.scale.setScalar(Math.max(0.001, scale));
        }
      } else {
        d.rotation.set(this.spin[i]! * t, this.spin[i]! * t * 0.7, 0);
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
  ) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
          side: THREE.DoubleSide,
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

  update(now: number) {
    for (const item of this.items) {
      if (!item.mesh.visible) continue;
      const t = (now - item.start) / item.duration;
      if (t >= 1) {
        item.mesh.visible = false;
        continue;
      }
      const ease = 1 - (1 - t) ** 3;
      item.mesh.scale.setScalar(item.from + (item.to - item.from) * ease);
      item.mesh.material.opacity = item.opacity * (1 - t) ** 1.5;
    }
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

export type ProjectileKind = "bolt" | "arrow" | "orb" | "rune";

interface Flight {
  kind: ProjectileKind;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  duration: number;
  arc: number;
  color: THREE.Color;
  onHit?: () => void;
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
  private readonly scorches: Decals;
  private readonly bolts: THREE.InstancedMesh;
  private readonly orbs: THREE.InstancedMesh;
  private readonly flights: Flight[] = [];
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
  private readonly meteorPool: THREE.Group[] = [];
  private readonly flash = new THREE.PointLight(0xffa040, 0, 12, 1.6);
  private flashStart = -1e9;
  private flashPower = 0;
  private trauma = 0;
  private readonly calm =
    typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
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
    this.scorches = new Decals(scene, new THREE.CircleGeometry(1, 32), 8, false, 0.07);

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
      0x7a4a22,
    );
    const tip = paint(
      new THREE.ConeGeometry(0.08, 0.22, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5),
      0xd8dde6,
    );
    const fletch = paint(new THREE.BoxGeometry(0.16, 0.02, 0.18).translate(0, 0, -0.34), 0xf2efe6);
    this.bolts = new THREE.InstancedMesh(
      mergeGeometries([shaft.toNonIndexed(), tip.toNonIndexed(), fletch.toNonIndexed()])!,
      new THREE.MeshLambertMaterial({ vertexColors: true }),
      64,
    );
    this.orbs = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.26, 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      32,
    );
    // Цвет у каждого заряда свой: заводим буфер цветов до первой отрисовки.
    this.orbs.setColorAt(0, WHITE);
    for (const m of [this.bolts, this.orbs]) {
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
    now: number,
    onHit?: () => void,
    color: THREE.ColorRepresentation = kind === "orb" ? 0xffc860 : 0xffe6a8,
  ) {
    const distance = from.distanceTo(to);
    const speed = kind === "orb" ? 16 : kind === "rune" ? 21 : kind === "arrow" ? 24 : 22;
    this.flights.push({
      kind,
      from: from.clone(),
      to: to.clone(),
      start: now,
      duration: Math.max(90, (distance / speed) * 1000),
      arc: kind === "orb" ? 0.4 : kind === "rune" ? 0.25 : Math.min(1.4, distance * 0.12),
      color: new THREE.Color(color),
      onHit,
    });
  }

  private flightPoint(f: Flight, t: number, out: THREE.Vector3) {
    return out.lerpVectors(f.from, f.to, t).setY(out.y + f.arc * 4 * t * (1 - t));
  }

  private updateFlights(now: number) {
    let bolts = 0,
      orbs = 0;
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i]!;
      const t = (now - f.start) / f.duration;
      if (t >= 1) {
        this.flights.splice(i, 1);
        f.onHit?.();
        continue;
      }
      const p = this.flightPoint(f, t, this.tmp);
      const ahead = this.flightPoint(f, Math.min(1, t + 0.05), this.tmp2);
      const d = this.dummy;
      d.position.copy(p);
      d.lookAt(ahead);
      // Направление полёта: след тянется штрихом назад.
      const back = this.tmp3.subVectors(p, ahead).normalize();
      if (f.kind === "orb" || f.kind === "rune") {
        const rune = f.kind === "rune";
        d.scale.setScalar((rune ? 0.7 : 1) * (1 + 0.2 * Math.sin(now / 40)));
        d.updateMatrix();
        if (orbs < this.orbs.instanceMatrix.count) {
          this.orbs.setColorAt(orbs, this.tint.copy(f.color).lerp(WHITE, 0.55));
          this.orbs.setMatrixAt(orbs++, d.matrix);
        }
        // Ореол вокруг ядра и цветной хвост из искр.
        this.glow.spawn(p, this.tmp2.set(0, 0, 0), f.color, 0.05, rune ? 0.55 : 0.75);
        for (let k = 0; k < 2; k++)
          this.glow.spawn(
            p,
            this.tmp2
              .copy(back)
              .multiplyScalar(rand(2, 4))
              .add(new THREE.Vector3(rand(-0.4, 0.4), rand(-0.2, 0.5), rand(-0.4, 0.4))),
            f.color,
            rand(0.18, 0.3),
            rand(0.12, 0.22),
            { drag: 3 },
          );
      } else {
        // Светлый штрих за болтом и стрелой.
        this.glow.spawn(p, this.tmp2.copy(back).multiplyScalar(5), f.color, 0.12, 0.1, {
          drag: 8,
        });
        d.scale.setScalar(f.kind === "arrow" ? 1.5 : 1.35);
        d.updateMatrix();
        if (bolts < this.bolts.instanceMatrix.count) this.bolts.setMatrixAt(bolts++, d.matrix);
      }
    }
    this.bolts.count = bolts;
    this.orbs.count = orbs;
    this.bolts.instanceMatrix.needsUpdate = true;
    this.orbs.instanceMatrix.needsUpdate = true;
    if (this.orbs.instanceColor) this.orbs.instanceColor.needsUpdate = true;
  }

  // ---------- Готовые эффекты ----------

  /** Искры удара. */
  sparks(pos: THREE.Vector3, color: THREE.ColorRepresentation = 0xfff0b0, count = 8, power = 4) {
    for (let i = 0; i < count; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0.2, 1.2), rand(-1, 1))
        .normalize()
        .multiplyScalar(rand(0.5, 1) * power);
      this.glow.spawn(pos, v, color, rand(0.15, 0.3), rand(0.1, 0.2), { gravity: 6, drag: 3 });
    }
  }

  /** Облачко пыли у земли (появление бойца, шаг голема). */
  dust(pos: THREE.Vector3, count = 10, radius = 0.8, color: THREE.ColorRepresentation = 0xd9c7a0) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
      const p = new THREE.Vector3(
        pos.x + Math.cos(a) * radius * 0.3,
        0.2,
        pos.z + Math.sin(a) * radius * 0.3,
      );
      const v = new THREE.Vector3(Math.cos(a), rand(0.2, 0.6), Math.sin(a)).multiplyScalar(
        radius * rand(1.6, 2.6),
      );
      this.smokePool.spawn(p, v, color, rand(0.45, 0.7), rand(0.35, 0.55), {
        drag: 3.5,
        grow: 0.8,
      });
    }
  }

  /** Клуб дыма (смерть бойца). */
  puff(pos: THREE.Vector3, count = 9, color: THREE.ColorRepresentation = 0xc9ced8) {
    for (let i = 0; i < count; i++) {
      const p = pos.clone().add(new THREE.Vector3(rand(-0.4, 0.4), rand(0, 0.8), rand(-0.4, 0.4)));
      const v = new THREE.Vector3(rand(-0.6, 0.6), rand(0.8, 1.6), rand(-0.6, 0.6));
      this.smokePool.spawn(p, v, color, rand(0.6, 0.9), rand(0.4, 0.65), { drag: 2, grow: 1.2 });
    }
  }

  /** Появление бойца или здания: кольцо цвета стороны, золотая волна и искры вверх. */
  summon(pos: THREE.Vector3, side: "player" | "enemy", now: number, radius = 1.1) {
    const ground = pos.clone().setY(0);
    this.rings.show(
      ground,
      side === "player" ? 0x5aa8ff : 0xff6a55,
      0.95,
      520,
      radius * 0.3,
      radius * 1.4,
      now,
    );
    this.rings.show(ground, 0xffe7a0, 0.8, 360, radius * 0.1, radius, now);
    this.sparks(ground.clone().setY(0.3), side === "player" ? 0xbfe0ff : 0xffd0c0, 10, 3);
    const rune = this.runes[this.nextRune]!;
    this.nextRune = (this.nextRune + 1) % this.runes.length;
    rune.mesh.position.set(ground.x, 0.06, ground.z);
    rune.mesh.material.color.set(side === "player" ? 0x7fc0ff : 0xff8a70);
    rune.mesh.visible = true;
    rune.start = now;
    rune.radius = radius * 1.15;
  }

  /** Пыль из-под ног идущего бойца. heavy — тяжёлый шаг голема с кольцом по земле. */
  footstep(pos: THREE.Vector3, size: number, now: number, heavy = false) {
    for (let i = 0; i < (heavy ? 5 : 2); i++) {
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
    if (heavy) this.rings.show(pos, 0xe8d8b0, 0.32, 380, 0.3, 1.1, now);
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
    if (Math.random() < (2.5 + heat * 8) * dt) {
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
    if (Math.random() < 22 * dt) {
      const p = this.tmp.set(
        top.x + rand(-0.3, 0.3) * width,
        top.y + rand(-0.3, 0.2),
        top.z + rand(-0.3, 0.3) * width,
      );
      const v = this.tmp2.set(rand(-0.2, 0.2), rand(1, 2), rand(-0.2, 0.2));
      const color = Math.random() < 0.5 ? 0xff7a26 : 0xffc04a;
      this.glow.spawn(p, v, color, rand(0.35, 0.55), rand(0.26, 0.42), { drag: 1 });
    }
  }

  /** Вспышка у бойницы при выстреле башни или здания. */
  muzzle(pos: THREE.Vector3, color: THREE.ColorRepresentation = 0xfff0c0) {
    for (let i = 0; i < 5; i++) {
      const v = this.tmp2.set(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).multiplyScalar(1.4);
      this.glow.spawn(pos, v, color, rand(0.12, 0.2), rand(0.1, 0.18), { drag: 4 });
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
    this.rings.show(pos, color, 0.9, 420, radius * 0.2, radius, now);
  }

  /** Взрыв: вспышка, огонь, дым, кольцо, свет и тряска. */
  explosion(pos: THREE.Vector3, radius: number, now: number, shake = 0.35) {
    const center = pos.clone().setY(0.5);
    // Вспышка в центре и плотные мультяшные клубы огня: жёлтая сердцевина, красные края.
    this.glow.spawn(center.clone().setY(1), this.tmp2.set(0, 0, 0), 0xc87830, 0.14, radius * 1.1);
    for (let i = 0; i < 22; i++) {
      const a = rand(0, Math.PI * 2),
        r = rand(0, radius * 0.75);
      const p = center
        .clone()
        .add(new THREE.Vector3(Math.cos(a) * r, rand(0, 0.7), Math.sin(a) * r));
      const inner = r < radius * 0.3;
      this.smokePool.spawn(
        p,
        new THREE.Vector3(Math.cos(a) * 2, rand(1.5, 3.2), Math.sin(a) * 2),
        inner ? 0xffd860 : i % 2 ? 0xff8a24 : 0xe8501c,
        rand(0.3, 0.55),
        rand(0.75, 1.15) * Math.max(1, radius * 0.4),
        { drag: 3 },
      );
    }
    this.rings.show(pos, 0xfff1c8, 0.9, 260, radius * 0.2, radius * 1.45, now);
    for (let i = 0; i < 34; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0.3, 1.4), rand(-1, 1))
        .normalize()
        .multiplyScalar(rand(0.4, 1) * radius * 3.2);
      const color = i % 3 === 0 ? 0xffc860 : i % 3 === 1 ? 0xd86a1a : 0xb83a10;
      this.glow.spawn(
        center,
        v,
        color,
        rand(0.3, 0.6),
        rand(0.3, 0.6) * Math.max(1, radius * 0.5),
        { drag: 3, gravity: 1.5 },
      );
    }
    for (let i = 0; i < 16; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0.4, 1), rand(-1, 1))
        .normalize()
        .multiplyScalar(rand(0.5, 1) * radius * 1.6);
      this.smokePool.spawn(center, v, i % 2 ? 0x8a817a : 0xa69d94, rand(0.8, 1.3), rand(0.5, 0.8), {
        drag: 2.2,
        grow: 1.4,
      });
    }
    this.rings.show(pos, 0xffb050, 1, 380, radius * 0.3, radius * 1.15, now);
    this.flash.position.set(pos.x, 1.6, pos.z);
    this.flashStart = now;
    this.flashPower = 26 * Math.min(2, radius / 2);
    this.shake(shake);
  }

  /** Обломки башни. */
  debris(
    pos: THREE.Vector3,
    count: number,
    spread: number,
    color: THREE.ColorRepresentation = 0x8a8f99,
  ) {
    for (let i = 0; i < count; i++) {
      const p = pos
        .clone()
        .add(
          new THREE.Vector3(
            rand(-spread, spread) * 0.5,
            rand(0.5, 2.5),
            rand(-spread, spread) * 0.5,
          ),
        );
      const v = new THREE.Vector3(rand(-1, 1), rand(0.6, 1.6), rand(-1, 1)).multiplyScalar(
        rand(2, 5),
      );
      this.debrisPool.spawn(p, v, i % 4 === 0 ? 0xb5523c : color, rand(1.6, 2.4), rand(0.25, 0.5), {
        gravity: 14,
        drag: 0.5,
      });
    }
  }

  /** Тёмное пятно ожога, медленно исчезает. */
  scorch(pos: THREE.Vector3, radius: number, now: number) {
    this.scorches.show(pos, 0x1d140e, 0.55, 3200, radius * 0.85, radius, now);
  }

  /** Тряска камеры. Сила складывается и затухает; при «уменьшить движение» выключена. */
  shake(amount: number) {
    if (!this.calm) this.trauma = Math.min(1, this.trauma + amount);
  }

  // ---------- Огненный шар ----------

  private meteorMesh() {
    const cached = this.meteorPool.pop();
    if (cached) return cached;
    const group = new THREE.Group();
    const glowMat = (color: number, opacity: number) =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
    // Плотное раскалённое ядро; языки пламени и хвост рисуются частицами в updateMeteors.
    // Мультяшный шар: жёлтое ядро, оранжевая оболочка и тёмно-красный контур.
    const solid = (r: number, color: number, side: THREE.Side = THREE.FrontSide) =>
      new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 2),
        new THREE.MeshBasicMaterial({ color, side }),
      );
    group.add(solid(0.5, 0xffe27a));
    group.add(solid(0.66, 0xff7a1c, THREE.BackSide));
    group.add(solid(0.74, 0x6a1606, THREE.BackSide));
    group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), glowMat(0xb83c0c, 0.35)));
    group.scale.setScalar(1.35);
    this.scene.add(group);
    return group;
  }

  /** Огненный шар падает с неба и долетает до точки ровно к моменту взрыва. */
  fireball(target: THREE.Vector3, now: number, durationMs: number) {
    const group = this.meteorMesh();
    group.visible = true;
    const to = target.clone().setY(0.4);
    const from = to.clone().add(new THREE.Vector3(-3.5, 15, 6));
    group.position.copy(from);
    this.meteors.push({ group, from, to, start: now, duration: Math.max(200, durationMs) });
  }

  private updateMeteors(now: number) {
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i]!;
      const t = Math.min(1, (now - m.start) / m.duration);
      // Разгон к земле: сначала медленно, потом быстро.
      const e = t * t;
      m.group.position.lerpVectors(m.from, m.to, e);
      m.group.rotation.x += 0.2;
      m.group.rotation.y += 0.13;
      const p = m.group.position;
      // Ореол шара и хвост из плотных огненных клубов: жёлтые у шара, дальше красные.
      this.glow.spawn(p, this.tmp2.set(0, 0, 0), 0xa8400c, 0.05, 1.8);
      const back = this.tmp3.subVectors(m.from, m.to).normalize();
      for (let k = 0; k < 3; k++) {
        const v = new THREE.Vector3(rand(-0.5, 0.5), rand(-0.2, 0.5), rand(-0.5, 0.5));
        v.addScaledVector(back, rand(3, 6));
        const color = k === 0 ? 0xffd25a : k === 1 ? 0xff8a24 : 0xe0461a;
        this.smokePool.spawn(p, v, color, rand(0.3, 0.5), rand(0.75, 1.05), { drag: 4 });
      }
      for (let k = 0; k < 3; k++) {
        const v = new THREE.Vector3(rand(-1, 1), rand(-0.5, 1), rand(-1, 1));
        this.glow.spawn(p, v.addScaledVector(back, 4), 0xc0501a, rand(0.2, 0.35), rand(0.12, 0.2), {
          drag: 2,
        });
      }
      // Редкий дым — чуть позади огня, чтобы не перекрывать его.
      if (Math.random() < 0.3)
        this.smokePool.spawn(
          this.tmp2.copy(p).addScaledVector(back, 1.6),
          new THREE.Vector3(rand(-0.3, 0.3), 0.6, rand(-0.3, 0.3)).addScaledVector(back, 2),
          0x8a817a,
          1,
          0.5,
          { grow: 1.2, drag: 1.5 },
        );
      if (t >= 1) {
        m.group.visible = false;
        this.meteorPool.push(m.group);
        this.meteors.splice(i, 1);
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

  update(dt: number, now: number) {
    this.updateFlights(now);
    this.updateMeteors(now);
    this.glow.update(dt);
    this.smokePool.update(dt);
    this.debrisPool.update(dt);
    this.rings.update(now);
    this.scorches.update(now);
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
      rune.mesh.material.opacity = Math.min(1, t * 8) * (1 - t) ** 1.5;
    }
    for (const item of this.slashes) {
      if (!item.mesh.visible) continue;
      const t = (now - item.start) / 170;
      if (t >= 1) {
        item.mesh.visible = false;
        continue;
      }
      const e = 1 - (1 - t) ** 3;
      item.mesh.rotation.y = item.yaw + 0.8 - 1.6 * e;
      item.mesh.scale.setScalar(item.size * (0.85 + 0.25 * e));
      item.mesh.material.opacity = 0.95 * (1 - t) ** 1.4;
    }
    const ft = (now - this.flashStart) / 320;
    this.flash.intensity = ft < 1 ? this.flashPower * (1 - ft) ** 2 : 0;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma * 0.55;
    this.shakeOffset.set(rand(-s, s), rand(-s, s) * 0.5, rand(-s, s));
    this.updateFloaters(now);
  }

  /** Сколько эффектов сейчас в полёте (для тестов). */
  get activeFlights() {
    return this.flights.length + this.meteors.length;
  }
}
