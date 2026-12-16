import { griffinPlaceholder, type Animated, type Models } from "./models";
import { towerModel } from "./towerModel";
import { Indicators } from "./indicators";
import { landscape } from "./scenery";
import { Butterflies } from "./ambient";
import { buildTerrain, type Terrain } from "./terrain";
import { facing } from "./facing";
import { GriffinActor } from "./griffin";
import { installPreview } from "./preview";
import {
  tumble,
  deathScale,
  DROP_MS,
  SWINGS,
  Glide,
  Recoil,
  landing,
  lunge,
  turn,
  type Swing,
} from "./motion";
import { nearestAllowed, type GroundPoint } from "./placement";
import { Range, circle } from "./range";
import { Effects } from "./effects";
import { TICK_RATE } from "../sim/core";
import type { BattleGrid } from "../sim/navigation";
import { canHit, type Tower } from "../sim/combat";
import type { Card } from "../sim/cards";
import { inRadius, type Building, type Spell } from "../sim/structures";
import type { CombatEvent, Projectile, Unit } from "../sim/units";
import * as THREE from "three";
import { celMaterial, toonify } from "./toon";
import { glowTexture } from "./fxTextures";

const WHITE = new THREE.Color(1, 1, 1);
import {
  type TowerSlot,
  buildingFootprint,
  cellCenter,
  cellToWorld,
  rectCells,
  simToWorld,
  worldToCell,
  worldToSim,
  type GridPos,
  type Side,
} from "../shared/grid";

/** События боя для звука. Отрисовка сообщает о них, когда показывает. */
export type ViewEvent =
  | { type: "spawn"; id: string; side: Side; pos: THREE.Vector3 }
  | { type: "attack"; id: string; side: Side; pos: THREE.Vector3 }
  | { type: "impact"; id: string; pos: THREE.Vector3 }
  | { type: "death"; id: string; side: Side; pos: THREE.Vector3 }
  | { type: "tower-destroyed"; king: boolean; side: Side; pos: THREE.Vector3 }
  | { type: "building-destroyed"; pos: THREE.Vector3 }
  | { type: "fireball"; side: Side; pos: THREE.Vector3 }
  | { type: "explosion"; pos: THREE.Vector3 };

const easeOutBack = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

const FORBIDDEN_TINT = new THREE.Color(0xff4a36);
const FOOTPRINT_TINT = new THREE.Color(0xffffff);

/**
 * Клетка запретной зоны: красная заливка с косой штриховкой. Штрихи совпадают на стыках,
 * поэтому соседние клетки сливаются в одну сплошную область без видимой сетки.
 */
function hatchTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "rgba(255,255,255,0.24)";
  g.fillRect(0, 0, size, size);
  g.strokeStyle = "rgba(255,255,255,0.95)";
  g.lineWidth = 6;
  for (let k = -size; k <= size * 2; k += 16) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k - size, size);
    g.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Телефон или планшет: палец вместо мыши. */
const PHONE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** Наклон камеры от горизонта в градусах. Камера ровная (без перспективы) и не вращается. */
const CAMERA_PITCH_DEG = 60;
/** Бойцы крупнее моделей по умолчанию, в одну меру с телами в cards.json (+12%). */
const UNIT_SIZE = 1.12;

const crystalY = (king: boolean) => (king ? 4.9 : 4.15);

// Подписи и границы кадра сохраняют прежние высоты независимо от размера модели.
function towerBar(slot: TowerSlot) {
  return slot.kind === "king" ? 6.62 : 5.67;
}

const SIDE_GLOW: Record<Side, number> = { player: 0x6fd2ff, enemy: 0xff6a5a };
/** Заряды башен — насыщеннее свечения кристалла, чтобы читались на траве. */
const SIDE_SHOT: Record<Side, number> = { player: 0x2f95ff, enemy: 0xff3d2e };

/**
 * Кадр неподвижной ровной (ортографической) камеры: самый крупный масштаб, при котором
 * все точки (углы поля и подписи башен) помещаются в холст с отступами в экранных пикселях.
 */
export function fitCamera(
  points: readonly THREE.Vector3[],
  pitch: number,
  w: number,
  h: number,
  mirror = false,
) {
  const label = 22,
    bottomPadding = 5;
  const dist = 60;
  const camera = new THREE.OrthographicCamera();
  // Развёрнутый вид (второй игрок онлайн): камера с другой стороны поля.
  camera.position.set(0, dist * Math.sin(pitch), (mirror ? -1 : 1) * dist * Math.cos(pitch));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const p = new THREE.Vector3();
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const point of points) {
    p.copy(point).applyMatrix4(camera.matrixWorldInverse);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const room = Math.max(1, h - label - bottomPadding);
  const scale = Math.min(w / (maxX - minX), room / (maxY - minY));
  const spare = (room - (maxY - minY) * scale) / 2;
  const top = maxY + (label + spare) / scale;
  const cx = (minX + maxX) / 2;
  return {
    position: camera.position.clone(),
    frame: {
      left: cx - w / (2 * scale),
      right: cx + w / (2 * scale),
      top,
      bottom: top - h / scale,
    },
  };
}

interface Delayed {
  at: number;
  run?: () => void;
}

type Flashy = THREE.Material & { emissive: THREE.Color };

/**
 * Свои копии материалов, чтобы вспыхивать белым при попадании, не задевая
 * других бойцов той же модели. Копии используют ту же программу шейдера.
 */
function ownMaterials(root: THREE.Object3D): Flashy[] {
  const list: Flashy[] = [];
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const copy = (m: THREE.Material) => {
      const c = celMaterial(m);
      if ("emissive" in c && c.emissive instanceof THREE.Color) list.push(c as Flashy);
      return c;
    };
    node.material = Array.isArray(node.material) ? node.material.map(copy) : copy(node.material);
  });
  // Мультяшный вид: ободок на собственных копиях материалов и тёмная обводка.
  toonify(root);
  return list;
}

function flash(materials: readonly Flashy[], amount: number) {
  for (const m of materials) m.emissive.setRGB(amount, amount * 0.92, amount * 0.8);
}

interface Aim {
  target: Projectile["target"];
  lethal: boolean;
}

interface Pawn {
  root: THREE.Group;
  flash: Flashy[];
  flashing: boolean;
  actor?: Animated;
  dying?: number;
  readyAt: number;
  hp: number;
  bornAt: number;
  hitAt: number;
  /** Когда поднялось последнее облачко пыли из-под ног. */
  stepAt: number;
  /** Внутренняя группа модели: выпад, наклон, покачивание, сплющивание. */
  pose: THREE.Group;
  /** Куда боец хочет смотреть; модель доворачивается плавно. */
  yaw: number;
  swing?: Swing;
  swingAt: number;
  glide: Glide;
  recoil: Recoil;
  contactBy: number;
  foot: number;
  unit: Readonly<Unit>;
  /** До этого момента анимация почти стоит: «замирание» в момент удара. */
  stopUntil: number;
  lean: number;
  waddle: number;
}

/** Башня или здание: что было на прошлом кадре, чтобы заметить выстрел и урон. */
interface Watch {
  hp: number;
  hitAt: number;
  shotAt: number;
}

export interface CellPick {
  cell: GridPos;
  world: THREE.Vector3;
}

export class ArenaView {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly placementOverlay: THREE.InstancedMesh;
  private readonly terrain: Terrain;
  private readonly butterflies: Butterflies;
  private readonly placementSet: Set<number>;
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private showPlacement = false;
  private selected: Card | null = null;
  private revision = -1;
  private crowdRevision = -1;
  private footprint = new Set<number>();
  private hovered: number | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly grid: BattleGrid,
    private readonly models: Models,
    /** Сторона этого игрока. В онлайне второй игрок играет за "enemy" и видит поле развёрнутым. */
    private readonly local: Side = "player",
  ) {
    this.fx = new Effects(this.scene, this.camera, canvas);
    if (import.meta.env.DEV)
      this.preview = installPreview(
        this.scene,
        models,
        this.fx,
        SIDE_GLOW.enemy,
        crystalY(false),
        UNIT_SIZE,
      );
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 3));
    // Мягкая передача ярких цветов без пересвета: мультяшная палитра остаётся сочной.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.background = new THREE.Color(0x2f5a2c);

    this.scene.add(new THREE.HemisphereLight(0xdceeff, 0x779354, 1.48));
    const sun = new THREE.DirectionalLight(0xffe5bd, 2.85);
    sun.position.set(-13, 24, 9);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, {
      left: -25,
      right: 25,
      top: 23,
      bottom: -23,
      near: 0.5,
      far: 56,
    });
    sun.shadow.camera.updateProjectionMatrix();
    // Карта теней крупная, чтобы края теней не были «лесенкой»; на телефонах вдвое меньше.
    sun.shadow.mapSize.setScalar(PHONE ? 2048 : 4096);
    sun.shadow.radius = 3;
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.0003;
    this.terrain = buildTerrain(
      this.scene,
      grid.cfg,
      grid.towers,
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    this.butterflies = new Butterflies(this.scene, grid.cfg);
    landscape(this.scene, models, grid.cfg);
    this.scene.add(sun);

    const { width, height } = grid.cfg;
    // Пока игрок держит карту, туда, куда ставить нельзя, ложится красная штриховка.
    this.placementOverlay = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: hatchTexture(),
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        toneMapped: false,
      }),
      width * height,
    );
    this.placementOverlay.frustumCulled = false;
    this.scene.add(this.placementOverlay);
    this.aim.rotation.x = -Math.PI / 2;
    this.aim.visible = false;
    this.aim.renderOrder = 4;
    this.scene.add(this.aim);

    this.placementSet = new Set(grid.placementCells(local).map((c) => this.index(c)));
    this.addTowers();
    this.refreshColors();

    this.resize();
    // Размер холста меняется не только вместе с окном — при появлении карт в руке,
    // повороте телефона, скрытии адресной строки. Следим за ним без опроса в каждом кадре.
    new ResizeObserver(() => (this.sizeChanged = true)).observe(canvas);
  }

  private placement() {
    this.revision = this.grid.revision;
    this.crowdRevision = this.grid.crowdRevision;
    this.placementSet.clear();
    this.placementCenters.length = 0;
    for (let row = 0; row < this.grid.cfg.height; row++)
      for (let col = 0; col < this.grid.cfg.width; col++) {
        const c = { col, row };
        if (
          this.selected
            ? this.grid.canPlay(this.selected, cellCenter(c, this.grid.cfg), this.local)
            : this.grid.canPlaceUnit(c, this.local)
        ) {
          this.placementSet.add(this.index(c));
          const w = cellToWorld(c, this.grid.cfg);
          this.placementCenters.push({ x: w.x, z: w.z });
        }
      }
  }

  setShowPlacement(show: boolean, card: Card | null = null): void {
    this.selected = card;
    this.inspected = undefined;
    this.range.mesh.visible = false;
    this.setGhost(null);
    this.aim.visible = false;
    this.footprint.clear();
    this.placement();
    this.showPlacement = show;
    this.refreshColors();
  }

  /**
   * Куда встанет выбранная карта, если отпустить её над точкой hit. Если там ставить
   * нельзя, призрак прижимается к ближайшему краю разрешённой зоны. null — некуда.
   */
  snap(hit: CellPick): CellPick | null {
    const card = this.selected;
    if (!card) return hit;
    if (card.type === "spell" || this.placementSet.has(this.index(hit.cell))) {
      const center = cellToWorld(hit.cell, this.grid.cfg);
      return { cell: hit.cell, world: new THREE.Vector3(center.x, 0, center.z) };
    }
    const point = nearestAllowed(
      { x: hit.world.x, z: hit.world.z },
      this.placementCenters,
      this.grid.cfg.cellSize,
      // Бойцы и здания встают ровно по клеткам: призрак прыгает с клетки на клетку.
      true,
    );
    if (!point) return null;
    const world = new THREE.Vector3(point.x, 0, point.z);
    const cell = worldToCell(world, this.grid.cfg);
    return cell ? { cell, world } : null;
  }

  /**
   * Экранные координаты → клетка. null, если мимо арены. clamp — курсор над холстом,
   * но за краем поля (например, над деревьями): берём ближайшую клетку на краю.
   */
  pick(clientX: number, clientY: number, clamp = false): CellPick | null {
    const rect = this.canvas.getBoundingClientRect();
    if (
      clamp &&
      (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom)
    )
      return null;
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    if (clamp) {
      const { width, height, cellSize } = this.grid.cfg;
      const hx = (width * cellSize) / 2 - 0.01,
        hz = (height * cellSize) / 2 - 0.01;
      hit.x = THREE.MathUtils.clamp(hit.x, -hx, hx);
      hit.z = THREE.MathUtils.clamp(hit.z, -hz, hz);
    }
    const cell = worldToCell({ x: hit.x, y: hit.y, z: hit.z }, this.grid.cfg);
    return cell ? { cell, world: hit } : null;
  }

  setHovered(hit: CellPick | null): void {
    const cell = hit?.cell;
    this.aim.visible = false;
    const card = this.selected;
    if (!this.inspected) this.range.mesh.visible = false;
    if (hit && card?.type === "spell") this.range.show(hit.world, card.spell.radius);
    if (hit && card?.type === "unit") {
      this.aim.position.set(hit.world.x, 0.05, hit.world.z);
      this.aim.scale.setScalar(card.count > 1 ? 0.95 : card.unit.radius * 1.8);
      this.aim.visible = true;
    }
    this.footprint.clear();
    if (cell && this.selected?.type === "building" && this.placementSet.has(this.index(cell))) {
      if (this.ghost?.root.visible)
        this.range.show(
          this.ghost.root.position,
          this.selected.building.attackRadius,
          SIDE_SHOT.player,
        );
      for (const c of rectCells(buildingFootprint(cell, this.selected.building.size)))
        this.footprint.add(this.index(c));
    }
    this.hovered = cell ? this.index(cell) : null;
    this.refreshColors();
  }

  private readonly placementCenters: GroundPoint[] = [];
  private ghost?: { id: string; root: THREE.Group; actors: Animated[] };
  private readonly ghosts = new Map<string, { root: THREE.Group; actors: Animated[] }>();

  /** Полупрозрачный боец или здание там, где карта встанет. null — спрятать. */
  setGhost(target: CellPick | null): void {
    const card = this.selected;
    if (this.ghost && (!card || !target || this.ghost.id !== card.id))
      this.ghost.root.visible = false;
    if (!card || !target || card.type === "spell") return;
    let ghost = this.ghosts.get(card.id);
    if (!ghost) {
      ghost = this.makeGhost(card);
      this.ghosts.set(card.id, ghost);
      this.scene.add(ghost.root);
    }
    this.ghost = { id: card.id, ...ghost };
    ghost.root.visible = true;
    if (card.type === "building") {
      const anchor = buildingFootprint(target.cell, card.building.size);
      const cells = rectCells(anchor);
      const a = cellToWorld(cells[0]!, this.grid.cfg),
        b = cellToWorld(cells[cells.length - 1]!, this.grid.cfg);
      ghost.root.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    } else
      ghost.root.position.set(
        target.world.x,
        card.unit.movement === "air" ? 2.25 : 0,
        target.world.z,
      );
  }

  private makeGhost(card: Card) {
    const root = new THREE.Group();
    const actors: Animated[] = [];
    const parts: THREE.Object3D[] = [];
    if (card.type === "building") parts.push(this.obelisk(this.local));
    else if (card.type === "unit") {
      for (let member = 0; member < card.count; member++) {
        const actor = this.models.actor(card.id);
        const body =
          actor?.body ?? this.placeholderFor(card.id, card.unit.movement, card.count, this.local);
        if (actor) actors.push(actor);
        if (card.count > 1)
          body.position.add(
            new THREE.Vector3(member % 2 === 0 ? -0.26 : 0.26, 0, member < 2 ? 0.26 : -0.26),
          );
        parts.push(body);
      }
    }
    for (const part of parts) {
      part.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        node.castShadow = false;
        const fade = (m: THREE.Material) => {
          const copy = m.clone();
          copy.transparent = true;
          copy.opacity = 0.55;
          copy.depthWrite = false;
          return copy;
        };
        node.material = Array.isArray(node.material)
          ? node.material.map(fade)
          : fade(node.material);
      });
      root.add(part);
    }
    root.rotation.y = Math.PI;
    root.visible = false;
    return { root, actors };
  }

  private readonly cylinder = new THREE.CylinderGeometry(0.36, 0.36, 0.9, 20);
  private readonly materials = {
    player: new THREE.MeshLambertMaterial({ color: 0x205aff }),
    enemy: new THREE.MeshLambertMaterial({ color: 0xff3420 }),
  };
  private readonly towers = new Map<
    TowerSlot,
    { root: THREE.Group; bar: number; flash: Flashy[]; crystal: THREE.Object3D }
  >();
  private readonly labels = new Map<TowerSlot, HTMLSpanElement>();
  private readonly pawns = new Map<number, Pawn>();
  private readonly obelisks = new Map<number, THREE.Object3D>();
  private readonly indicators = new Indicators(this.scene, this.camera);
  private readonly fx: Effects;
  private readonly preview?: ReturnType<typeof installPreview>;
  /** Подписка на события боя (звук). */
  onEvent?: (event: ViewEvent) => void;
  /** Номер последнего завершённого тика симуляции. */
  private tick = 0;
  private readonly cameraBase = new THREE.Vector3();
  private readonly watched = new Map<number, Watch>();
  private readonly meleeTargets = new Set<number>();
  private readonly aims = new Map<number, Aim>();
  private readonly buildingBorn = new Map<number, number>();
  private lastFrame = performance.now();
  private readonly cube = new THREE.BoxGeometry();
  private readonly boulder = new THREE.DodecahedronGeometry(0.7);
  private readonly slate = new THREE.MeshLambertMaterial({ color: 0x566071 });
  private readonly flyers = {
    player: griffinPlaceholder(this.materials.player.color),
    enemy: griffinPlaceholder(this.materials.enemy.color),
  };
  private readonly stone = new THREE.CylinderGeometry(0.36, 0.78, 1.8, 4);
  private readonly crystal = new THREE.OctahedronGeometry(0.47);
  private readonly gold = new THREE.MeshBasicMaterial({ color: 0xffde80 });
  private readonly aim = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffe09c,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    }),
  );
  private readonly range = new Range(this.scene);
  private readonly markerPool: ReturnType<typeof circle>[] = [];
  private readonly markers = new Map<number, ReturnType<typeof circle>>();

  private inspected?: { building: Building; until: number };

  inspectBuilding(x: number, y: number, buildings: readonly Building[]) {
    const hit = this.pick(x, y);
    if (!hit) return;
    // pick уже направил луч из камеры. Нажатие на вершину тоже выбирает здание.
    for (const building of buildings) {
      if (building.side !== this.local || !building.hp) continue;
      const mesh = this.obelisks.get(building.id);
      if (!mesh) continue;
      const onBase = rectCells(building.area).some((c) => this.index(c) === this.index(hit.cell));
      if (!onBase && !this.raycaster.intersectObject(mesh, true).length) continue;
      this.inspected = { building, until: performance.now() + 1400 };
      this.range.show(mesh.position, building.attackRadius, SIDE_SHOT[this.local]);
      return;
    }
  }

  private updateRange(
    now: number,
    units: readonly Unit[],
    towers: readonly Tower[],
    buildings: readonly Building[],
  ) {
    this.range.begin(now, this.fx.calm);
    const { mesh } = this.range;
    if (this.inspected && (now >= this.inspected.until || !this.inspected.building.hp)) {
      this.inspected = undefined;
      mesh.visible = false;
    }
    if (!mesh.visible) return;
    const source =
      this.selected?.type === "building" ? this.selected.building : this.inspected?.building;
    const center = worldToSim(mesh.position);
    for (const group of [units, towers, buildings]) {
      for (const target of group) {
        if (!target.hp || target.side === this.local || !inRadius(center, mesh.scale.x, target))
          continue;
        if (source) {
          if ("slot" in target) continue;
          if (
            "movement" in target &&
            (target.deployUntil > this.tick || !canHit(source, target.movement))
          )
            continue;
        }
        const size =
          "radius" in target
            ? target.radius + 0.23
            : ("slot" in target ? target.slot.area.width : target.area.width) * 0.57;
        const pos =
          this.pawns.get(target.id)?.root.position ??
          new THREE.Vector3().copy(simToWorld(target.pos));
        this.range.highlight(pos, size);
      }
    }
  }

  private effects(spells: readonly Spell[], now: number) {
    for (const spell of spells) {
      if (this.markers.has(spell.id)) continue;
      const mesh = this.markerPool.pop() ?? circle(0xff570d);
      const w = simToWorld(spell.pos);
      mesh.position.set(w.x, 0.04, w.z);
      mesh.scale.setScalar(spell.effect.radius);
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.markers.set(spell.id, mesh);
      const target = new THREE.Vector3(w.x, 0, w.z);
      this.fx.fireball(target, spell.detonateAt, spell.effect.delaySeconds * TICK_RATE);
      this.onEvent?.({ type: "fireball", side: spell.side, pos: target });
    }
    for (const [id, mesh] of this.markers) {
      if (spells.some((s) => s.id === id)) {
        // Метка цели пульсирует, пока летит огненный шар.
        mesh.material.uniforms.strength!.value = this.fx.calm
          ? 0.8
          : 0.78 + 0.18 * Math.sin(now / 100);
        continue;
      }
      const pos = mesh.position;
      const radius = mesh.scale.x;
      this.fx.explosion(pos, radius, now);
      this.fx.scorch(pos, radius * 0.75, now);

      this.onEvent?.({ type: "explosion", pos });
      mesh.removeFromParent();
      this.markerPool.push(mesh);
      this.markers.delete(id);
    }
  }

  render(
    units: readonly Readonly<Unit>[],
    towers: readonly Readonly<Tower>[],
    buildings: readonly Readonly<Building>[],
    spells: readonly Spell[],
    alpha: number,
  ): void {
    // Размер холста узнаём от ResizeObserver, а не чтением размеров в каждом кадре:
    // такое чтение заставляет браузер пересчитывать вёрстку и даёт рывки на телефонах.
    if (this.sizeChanged || window.devicePixelRatio !== this.size.dpr) {
      this.sizeChanged = false;
      this.resize();
    }
    const now = performance.now();
    this.effects(spells, now);
    this.adapt(now);
    this.terrain.update(now / 1000);

    this.runQueue(now);
    this.butterflies.update(now / 1000);
    const delta = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    if (this.ghost?.root.visible) for (const a of this.ghost.actors) a.update(delta, false, 0);
    this.indicators.begin(units.length + this.pawns.size, towers.length + buildings.length);
    let collapsed = false;
    for (const [id, mesh] of this.obelisks) {
      if (!buildings.some((b) => b.id === id)) {
        this.fx.puff(mesh.position.clone().setY(0.6), 12, 0x9aa0ab);
        this.fx.debris(mesh.position, 10, 1.4, 0x6b7280);
        this.onEvent?.({ type: "building-destroyed", pos: mesh.position.clone() });
        mesh.removeFromParent();
        this.obelisks.delete(id);
        this.buildingBorn.delete(id);
        this.watched.delete(id);
        this.lags.delete(id);
      }
    }
    for (const b of buildings) {
      let mesh = this.obelisks.get(b.id);
      if (!mesh) {
        mesh = toonify(this.obelisk(b.side));
        const w = simToWorld(b.pos);
        mesh.position.set(w.x, 0, w.z);
        this.obelisks.set(b.id, mesh);
        this.scene.add(mesh);
        this.buildingBorn.set(b.id, now);
        this.fx.dust(mesh.position, 14, 1.3);
        this.fx.summon(mesh.position, b.side, now, 1.8);
        this.onEvent?.({
          type: "spawn",
          id: "rune-obelisk",
          side: b.side,
          pos: mesh.position.clone(),
        });
      }
      // Здание опускается с небольшой высоты и пружинит.
      const t = Math.min(1, (now - this.buildingBorn.get(b.id)!) / 280);
      mesh.position.y = (1 - t) * 2.5;
      const top = mesh.position.clone().setY(2.7);
      this.watch(b, top, b.side, "rune-obelisk", now);
      const hit = this.watched.get(b.id)!;
      const shake = this.fx.calm ? 0 : Math.max(0, 1 - (now - hit.hitAt) / 140);
      mesh.scale.set(1 + 0.06 * shake, 1 - 0.08 * shake, 1 + 0.06 * shake);
      this.indicators.health(
        mesh.position,
        b.hp / b.maxHp,
        3.5,
        2,
        b.side,
        this.trail(b.id, b.hp / b.maxHp, hit.hitAt, now, delta),
      );
    }
    for (const tower of towers) {
      const slot = tower.slot;
      const visual = this.towers.get(slot);
      if (!visual) continue;
      const { root, bar, crystal } = visual;
      const label = this.labels.get(slot)!;
      if (tower.hp > 0) {
        const kind = slot.kind === "king" ? "king" : "tower";
        const king = slot.kind === "king";
        const top = root.position.clone().setY(crystalY(king));
        this.watch(tower, top, tower.side, kind, now);
        const hit = this.watched.get(tower.id)!;
        const shake = this.fx.calm ? 0 : Math.max(0, 1 - (now - hit.hitAt) / 140);
        const body = root.children[0];
        const phase = (now - hit.hitAt) * 0.09;
        body?.position.set(Math.sin(phase) * 0.06 * shake, 0, Math.sin(phase * 1.3) * 0.05 * shake);
        // Отдача при выстреле: башня коротко «приседает» и распрямляется.
        const kick = this.fx.calm ? 0 : Math.max(0, 1 - (now - hit.shotAt) / 180);
        body?.scale.set(1 + 0.025 * kick, 1 - 0.04 * kick, 1 + 0.025 * kick);
        // Кристалл медленно вращается, покачивается и вспыхивает при выстреле.
        crystal.rotation.y = now / 700;
        crystal.position.y = crystalY(king) + Math.sin(now / 520 + root.position.x) * 0.09;
        crystal.scale.setScalar(1 + 0.35 * kick);
        this.fx.smolder(top, tower.hp / tower.maxHp, slot.area.width * 0.5, Math.min(delta, 0.1));
        flash(visual.flash, shake * 0.16);
        this.indicators.health(
          root.position,
          tower.hp / tower.maxHp,
          bar,
          slot.area.width - 0.3,
          tower.side,
          this.trail(tower.id, tower.hp / tower.maxHp, hit.hitAt, now, delta),
        );
        if (label.textContent !== String(tower.hp)) label.textContent = String(tower.hp);
        continue;
      }
      const king = slot.kind === "king";
      collapsed = true;
      this.fx.collapse(
        root.position,
        crystal.getWorldPosition(new THREE.Vector3()),
        SIDE_GLOW[tower.side],
        king,
        slot.area.width,
        now,
      );
      this.onEvent?.({
        type: "tower-destroyed",
        king,
        side: tower.side,
        pos: root.position.clone(),
      });
      this.watched.delete(tower.id);
      this.lags.delete(tower.id);
      label.remove();
      this.labels.delete(slot);
      this.towers.delete(slot);
      root.removeFromParent();
      for (const m of visual.flash) m.dispose();
      // Геометрия кристалла и ореол у каждой башни свои.
      for (const part of crystal.children) {
        if (part instanceof THREE.Sprite) {
          part.material.map?.dispose();
          part.material.dispose();
        } else if (part instanceof THREE.Mesh) {
          part.geometry.dispose();
          part.material.dispose();
        }
      }
      const ruins = this.models.prop("ruins", slot.area.width * 0.98, 0.78);
      if (ruins) {
        ruins.position.copy(root.position);
        this.scene.add(ruins);
      }
    }

    if (this.revision !== this.grid.revision || this.crowdRevision !== this.grid.crowdRevision) {
      this.placement();
      this.refreshColors();
    }
    for (const unit of units) {
      let pawn = this.pawns.get(unit.id);
      if (!pawn) {
        const root = new THREE.Group();
        const pose = new THREE.Group();
        const actor = this.models.actor(unit.card.id, unit.side);
        pose.add(actor?.body ?? this.placeholder(unit));
        root.add(pose);
        // У бойцов только мягкое пятно тени под ногами: чётко и не путается с соседями.
        pose.traverse((node) => {
          node.castShadow = false;
        });
        root.rotation.y = unit.side === "player" ? Math.PI : 0;
        root.userData = { card: unit.card.id, side: unit.side };
        this.scene.add(root);
        pawn = {
          root,
          actor,
          flash: ownMaterials(root),
          flashing: false,
          readyAt: 0,
          hp: unit.hp,
          bornAt: now,
          hitAt: -1e9,
          stepAt: now,
          pose,
          yaw: root.rotation.y,
          swingAt: -1e9,
          glide: new Glide(),
          recoil: new Recoil(),
          contactBy: 0,
          foot: 1,
          unit,
          stopUntil: 0,
          lean: 0,
          waddle: 0,
        };
        this.pawns.set(unit.id, pawn);
        const ground = simToWorld(unit.pos);
        const at = new THREE.Vector3(ground.x, 0, ground.z);
        if (unit.movement === "air") this.fx.sparks(at.setY(2.2), 0xfff4d0, 10, 2.5);
        else if (unit.member === 0 || unit.card.count === 1) {
          // Пыль — в момент, когда боец ударится о землю.
          const dustAt = at.clone();
          const wide = unit.card.count > 1 ? 1.4 : unit.card.id === "stone-golem" ? 1.5 : 1;
          this.later(now + DROP_MS, () => {
            this.fx.dust(dustAt, 12, wide);
            if (unit.card.id === "stone-golem") this.fx.shake(0.12);
          });
          this.fx.summon(at, unit.side, now, unit.card.id === "stone-golem" ? 1.6 : 1.1);
        }
        if (unit.member === 0 || unit.card.count === 1)
          this.onEvent?.({ type: "spawn", id: unit.card.id, side: unit.side, pos: at });
      }
      if (unit.hp < pawn.hp && !this.meleeTargets.has(unit.id)) pawn.hitAt = now;
      pawn.hp = unit.hp;
      const { root, actor } = pawn;
      const { previous, pos } = unit;
      // Мелкие поправки от соседей не разворачивают модель и не запускают шаг.
      const moving =
        Math.hypot(previous.x - pos.x, previous.y - pos.y) > (unit.speed / TICK_RATE) * 0.25;
      const air = unit.movement === "air";
      const rat = unit.card.count > 1;
      const golem = unit.card.id === "stone-golem";
      if (unit.readyAt > pawn.readyAt) {
        const aim = this.aims.get(unit.id);
        const target = aim?.target.pos;
        if (target) pawn.yaw = facing(pos, target, pawn.yaw);
        this.attackEffect(unit, pawn, aim, now);
        pawn.readyAt = unit.readyAt;
      } else if (moving && now - pawn.swingAt > (pawn.swing?.duration ?? 0))
        pawn.yaw = facing(previous, pos, pawn.yaw);
      // Модель доворачивается плавно: тяжёлый голем медленнее, крысы — почти мгновенно.
      const oldYaw = root.rotation.y;
      root.rotation.y = turn(oldYaw, pawn.yaw, air ? 7 : golem ? 8 : rat ? 24 : 14, delta);
      // Замирание на долю секунды в момент удара даёт ощущение веса.
      const frozen = now < pawn.stopUntil;
      actor?.update(frozen ? delta * 0.08 : delta, moving, unit.readyAt, unit.speed);
      const w = simToWorld(
        {
          x: THREE.MathUtils.lerp(previous.x, pos.x, alpha),
          y: THREE.MathUtils.lerp(previous.y, pos.y, alpha),
        },
        air ? 2.25 : 0,
      );
      const { glide, recoil } = pawn;
      glide.follow(w.x, w.z, air, delta);
      const landed = recoil.update(now);
      root.position.set(glide.x + recoil.x, w.y + recoil.lift, glide.z + recoil.z);
      if (landed) this.fx.dust(root.position, rat ? 5 : 9, rat ? 0.72 : 1.25);
      const river = this.terrain.river;
      if (
        actor instanceof GriffinActor &&
        actor.downstroke &&
        Math.abs(w.z - river.center) > river.half
      )
        this.fx.downwash(root.position, root.rotation.y);
      // Пыль из-под ног: у голема тяжёлые редкие шаги, у крыс — мелкие частые.
      const stride = golem ? 620 : rat ? 260 : 400;
      if (moving && !air && !recoil.lift && now - pawn.stepAt > stride) {
        pawn.stepAt = now;
        pawn.foot *= -1;
        this.fx.footstep(
          root.position,
          golem ? 1.24 : rat ? 0.6 : 1,
          now,
          golem,
          root.rotation.y,
          pawn.foot,
          this.terrain.river,
        );
      }
      // Удар: замах, выпад вперёд (у стрелка — отдача назад) и наклон корпуса.
      const swing = pawn.swing;
      const swingT = swing ? (now - pawn.swingAt) / swing.duration : 1;
      const pose = pawn.pose;
      pose.position.set(0, 0, swing ? lunge(swingT, swing.reach) : 0);
      pose.rotation.y = 0;
      const follow = 1 - Math.exp(-10 * delta);
      pawn.lean += ((moving ? (golem ? 0.07 : rat ? 0.14 : 0.11) : 0) - pawn.lean) * follow;
      const swingLean = swing && swingT < 1 ? swing.lean * Math.sin(Math.PI * swingT) : 0;
      pose.rotation.x = pawn.lean + swingLean;
      // Покачивание с ноги на ногу в такт шагам; у голема — тяжёлое и широкое.
      const sway =
        moving && !air
          ? Math.sin((now / stride) * Math.PI) * (golem ? 0.08 : rat ? 0.06 : 0.04)
          : 0;
      pawn.waddle += (sway - pawn.waddle) * follow;
      const bank =
        air && !this.fx.calm
          ? glide.roll((root.rotation.y - oldYaw) / Math.max(0.001, delta), delta)
          : 0;
      pose.rotation.z = pawn.waddle + bank;
      if (recoil.tilt) tumble(pose, recoil, root.rotation.y, rat);
      // Появление: падает с высоты, сплющивается о землю и пружинит. Попадание: сплющивание.
      const hit = Math.max(0, 1 - (now - pawn.hitAt) / 130);
      let stretch = 1 - 0.2 * hit;
      let grow = 1;
      if (air) grow = 0.3 + 0.7 * easeOutBack(Math.min(1, (now - pawn.bornAt) / 260));
      else {
        const land = landing(now - pawn.bornAt);
        root.position.y += land.lift;
        stretch *= land.stretch;
      }
      // В покое боец «дышит».
      if (!moving && swingT >= 1) stretch *= 1 + 0.02 * Math.sin(now / 430 + unit.id * 1.7);
      root.scale.setScalar(grow * UNIT_SIZE);
      pose.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
      // Вспышка при попадании: белый отсвет на 130 мс.
      if (hit > 0 || pawn.flashing) {
        flash(pawn.flash, this.fx.calm ? 0 : hit * 0.65);
        pawn.flashing = hit > 0;
      }
      const ring = (rat ? 0.5 : golem ? 0.98 : 0.72) * UNIT_SIZE;
      this.indicators.ring(root.position, unit.side, ring);
      // Тень под бойцом: в прыжке и падении она меньше, чем на земле.
      const height = air ? 0 : root.position.y;
      this.indicators.shadow(
        root.position,
        ((air ? 0.8 : rat ? 0.6 : golem ? 1.18 : 0.74) * UNIT_SIZE) / (1 + height * 0.35),
        air,
      );
      // Время появления: кольцо на земле заполняется, пока боец готовится.
      const left = unit.deployUntil - (this.tick - 1 + alpha);
      if (left > 0 && unit.deployTicks > 0 && (unit.member === 0 || unit.card.count === 1))
        this.indicators.timer(
          root.position,
          rat ? 1.25 : ring * 1.25,
          1 - left / unit.deployTicks,
          unit.side,
        );
      // Полоска здоровья — только у раненых бойцов.
      if (unit.hp < unit.maxHp)
        this.indicators.health(
          root.position,
          unit.hp / unit.maxHp,
          (rat ? 1.4 : golem ? 3.65 : air ? 2.2 : 3.0) * UNIT_SIZE,
          rat ? 0.84 : golem ? 2.1 : 1.55,
          unit.side,
          this.trail(unit.id, unit.hp / unit.maxHp, pawn.hitAt, now, delta),
        );
    }
    this.updateRange(now, units, towers, buildings);
    this.aims.clear();
    this.meleeTargets.clear();
    if (import.meta.env.DEV) this.preview?.(now, delta, this.indicators);
    this.fx.update(Math.min(delta, 0.1), now, alpha === 1 ? Infinity : this.tick + alpha);
    this.fallen(now, delta);
    this.indicators.finish();
    this.camera.position.copy(this.cameraBase).add(this.fx.shakeOffset);
    this.renderer.render(this.scene, this.camera);
    // В последнем кадре main передаёт alpha=1 и останавливает цикл игры.
    if (collapsed && alpha === 1) this.finishCollapse(now);
  }

  private finishCollapse(start: number) {
    let last = start;
    const frame = (now: number) => {
      if (this.lastFrame !== start) return;
      // На редких кадрах не оставляем осколки и камеру застывшими в полёте.
      const end = Math.min(start + 3200, now);
      while (last < end) {
        const step = Math.min(100, end - last);
        last += step;
        this.fx.update(step / 1000, last, Infinity);
      }
      this.camera.position.copy(this.cameraBase).add(this.fx.shakeOffset);
      this.renderer.render(this.scene, this.camera);
      if (now - start < 3200) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private fallen(now: number, delta: number) {
    for (const [id, pawn] of this.pawns) {
      const { unit, actor, root, recoil } = pawn;
      if (unit.hp > 0 || now < pawn.contactBy) continue;
      const air = unit.movement === "air";
      const heavy = unit.card.id === "stone-golem";
      if (pawn.dying === undefined) {
        pawn.dying = now;
        this.onEvent?.({
          type: "death",
          id: unit.card.id,
          side: unit.side,
          pos: root.position.clone(),
        });
        pawn.glide.x = root.position.x;
        pawn.glide.z = root.position.z;
        recoil.die(now, root.rotation.y, heavy ? 0.35 : 1, this.fx.calm);
        flash(pawn.flash, 0);
        pawn.pose.rotation.set(0, 0, 0);
        pawn.pose.position.set(0, 0, 0);
        actor?.die();
      }
      const age = now - pawn.dying;
      const landed = recoil.update(now);
      // У грифона собственное падение с высоты полёта.
      root.position.set(pawn.glide.x + recoil.x, air ? 2.25 : recoil.lift, pawn.glide.z + recoil.z);
      if (landed) this.fx.dust(root.position, 8, heavy ? 1.8 : 1.1);
      const scale = deathScale(age);
      if (scale > 0) {
        pawn.pose.rotation.set(0, 0, 0);
        pawn.pose.position.set(0, 0, 0);
        if (recoil.tilt) tumble(pawn.pose, recoil, root.rotation.y, unit.card.id === "rat-pack");
        actor?.updateDeath(Math.min(delta, age / 1000));
        if (!actor) pawn.pose.rotation.z = 1.45 * Math.min(1, age / 350);
        root.scale.setScalar(scale * UNIT_SIZE);
        if (air) root.position.y *= scale;
        this.indicators.shadow(root.position, (heavy ? 1.05 : 0.65) * scale * UNIT_SIZE, false);
        continue;
      }
      this.fx.soul(root.position, unit.side);
      this.fx.puff(root.position, 8);
      actor?.dispose();
      for (const m of pawn.flash) m.dispose();
      this.lags.delete(id);
      root.removeFromParent();
      this.pawns.delete(id);
    }
  }

  /** Светлый «след урона» на полоске HP: держится миг после удара и плавно стекает. */
  private readonly lags = new Map<number, number>();
  private trail(key: number, ratio: number, hitAt: number, now: number, delta: number) {
    let lag = this.lags.get(key) ?? ratio;
    if (lag < ratio) lag = ratio;
    else if (now - hitAt > 280) lag = Math.max(ratio, lag - delta * 0.9);
    this.lags.set(key, lag);
    return lag;
  }

  /** При нескольких тиках между кадрами не теряем выстрелы и попадания. */
  afterTick(tick: number, events: readonly CombatEvent[]) {
    this.tick = tick;
    for (const event of events) {
      if (event.type === "blast") {
        const { target, pos, center } = event;
        if (target.movement === "air") continue;
        const pawn = this.pawns.get(target.id);
        if (!pawn) continue;
        const p = simToWorld(pos),
          origin = simToWorld(center);
        pawn.contactBy = 0;
        pawn.recoil.blast(
          performance.now(),
          p.x - origin.x,
          p.z - origin.z,
          target.card.id,
          this.fx.calm,
        );
      } else if (event.type === "splash") {
        // Соседи цели под огненным шаром мага: урон видно по полоске и вспышке бойца.
        continue;
      } else if (event.type === "melee") {
        this.aims.set(event.source.id, event);
        this.meleeTargets.add(event.target.id);
      } else {
        const { source, target } = event.shot;
        if (event.type === "shot") this.aims.set(source.id, { target, lethal: false });
        this.ranged(event);
      }
    }
  }

  private targetPoint(target: Projectile["target"], out: THREE.Vector3) {
    if ("movement" in target) {
      const pawn = this.pawns.get(target.id);
      const height = target.movement === "air" ? 0.65 : target.card.count > 1 ? 0.45 : 1.1;
      if (pawn) {
        const p = pawn.root.position;
        return out.set(p.x, p.y + height, p.z);
      }
      return out.copy(simToWorld(target.pos, target.movement === "air" ? 2.9 : height));
    }
    return out.copy(simToWorld(target.pos, 2));
  }

  private ranged(event: Extract<CombatEvent, { type: "shot" | "impact" }>) {
    const { source, target, from, firedAt, impactAt } = event.shot;
    const id =
      "slot" in source
        ? source.slot.kind === "king"
          ? "king"
          : "tower"
        : "area" in source
          ? "rune-obelisk"
          : source.card.id;
    const wind = id === "griffin";
    const obelisk = id === "rune-obelisk";
    const mage = id === "fire-mage";
    const kind = id === "crossbowman" ? "bolt" : wind ? "wind" : obelisk || mage ? "orb" : "rune";
    const color = wind ? 0x00dfcf : obelisk ? 0xffb52e : mage ? 0xff7a1a : SIDE_SHOT[source.side];
    const height =
      "slot" in source ? crystalY(source.slot.kind === "king") : obelisk ? 2.7 : wind ? 3.15 : 1.5;
    const origin = new THREE.Vector3().copy(simToWorld(from, height));
    const to = this.targetPoint(target, new THREE.Vector3());
    if (event.type === "shot") {
      this.fx.projectile(kind, origin, to, firedAt, impactAt, color, () =>
        target.hp > 0 ? this.targetPoint(target, to) : undefined,
      );
      return;
    }
    const now = performance.now();
    if (wind) this.fx.gust(to, facing(from, target.pos, 0), now);
    else if (kind === "bolt") this.fx.splinters(to, origin);
    else {
      this.fx.shockwave(to, obelisk ? 2 : mage ? 3 : 1.44, now, color);
      this.fx.sparks(to, color, 7, 4.5);
    }
    this.strike(
      { target, lethal: event.lethal },
      origin,
      SWINGS[id]?.knock ?? (obelisk ? 0.26 : 0.15),
      wind ? 60 : 50,
      now,
    );
    this.onEvent?.({ type: "impact", id, pos: to });
  }

  /** Урон и выстрелы башни или здания по сравнению с прошлым кадром. */
  private watch(source: Tower | Building, top: THREE.Vector3, side: Side, id: string, now: number) {
    const { hp, id: key } = source;
    let w = this.watched.get(key);
    if (!w) {
      w = { hp, hitAt: -1e9, shotAt: -1e9 };
      this.watched.set(key, w);
    }
    if (hp < w.hp) w.hitAt = now;
    if (this.aims.has(key)) {
      w.shotAt = now;
      this.fx.muzzle(top, id === "rune-obelisk" ? 0xffd77a : SIDE_GLOW[side]);
      this.onEvent?.({ type: "attack", id, side, pos: top.clone() });
    }
    w.hp = hp;
  }

  /** Отложенные эффекты: искры и отлёт в момент, когда удар «достаёт» цель. */
  private readonly queue: Delayed[] = [];
  private readonly freeQueue: Delayed[] = [];
  private later(at: number, run: () => void) {
    const item = this.freeQueue.pop() ?? { at };
    item.at = at;
    item.run = run;
    this.queue.push(item);
  }
  private runQueue(now: number) {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const item = this.queue[i]!;
      if (item.at > now) continue;
      const last = this.queue.pop()!;
      if (i < this.queue.length) this.queue[i] = last;
      item.run?.();
      item.run = undefined;
      this.freeQueue.push(item);
    }
  }

  /** Выстрел или удар бойца: замах, болт или искры, след меча, пыль от кулака. */
  private attackEffect(unit: Readonly<Unit>, pawn: Pawn, aim: Aim | undefined, now: number) {
    const id = unit.card.id;
    const root = pawn.root;
    this.onEvent?.({ type: "attack", id, side: unit.side, pos: root.position.clone() });
    const swing = SWINGS[id];
    if (swing) {
      pawn.swing = swing;
      pawn.swingAt = now;
    }
    if (!aim || unit.projectileSpeed !== undefined) return;
    const to = this.targetPoint(aim.target, new THREE.Vector3());
    // Только ближний бой ждёт замаха модели перед анимацией смерти.
    const victim = this.pawns.get(aim.target.id);
    if (victim && aim.lethal) victim.contactBy = now + (swing ? swing.duration * swing.impact : 0);
    const knock = swing?.knock ?? 0;
    const golem = id === "stone-golem";
    this.later(now + (swing ? swing.duration * swing.impact : 0), () => {
      const t = performance.now();
      const at = root.position;
      pawn.stopUntil = t + (golem ? 65 : 85);
      if (golem) {
        const fist = at
          .clone()
          .add(new THREE.Vector3(Math.sin(pawn.yaw), 1.05, Math.cos(pawn.yaw)));
        this.fx.slam(fist);
      } else if (id === "rat-pack") this.fx.bite(to);
      else {
        this.fx.sparks(to, 0xfff0b0, 9, 4);
        const ahead = new THREE.Vector3(Math.sin(pawn.yaw), 0, Math.cos(pawn.yaw)).multiplyScalar(
          0.45,
        );
        this.fx.slash(
          at
            .clone()
            .add(ahead)
            .setY(at.y + 1.15),
          pawn.yaw,
          t,
          1.8,
        );
      }
      this.strike(aim, at, knock, 85, t);
    });
  }

  private strike(aim: Aim, from: THREE.Vector3, knock: number, stop: number, now: number) {
    const pawn = this.pawns.get(aim.target.id);
    if (!pawn || pawn.dying !== undefined) return;
    const p = pawn.root.position;
    const mass = pawn.unit.card.id === "stone-golem" ? 0.25 : 1;
    if (aim.lethal) pawn.contactBy = 0;
    pawn.stopUntil = now + stop;
    pawn.hitAt = now;
    pawn.recoil.kick(
      now,
      p.x - from.x,
      p.z - from.z,
      knock * mass * (this.fx.calm ? 0.3 : 1),
      false,
      aim.lethal,
    );
  }

  private readonly obeliskTemplates = new Map<Building["side"], THREE.Group>();
  private obelisk(side: Building["side"]) {
    const template = this.obeliskTemplates.get(side);
    if (template) return template.clone();
    const model = this.models.prop("obelisk", 1.55, 3.05);
    if (model) {
      model.traverse((node) => {
        if (node instanceof THREE.Mesh && node.material.name === "stoneDark")
          node.material = this.materials[side];
      });
      // Сохраняем золотую руну на передней грани камня.
      const rune = new THREE.Mesh(this.crystal, this.gold);
      rune.scale.set(0.48, 0.81, 0.42);
      rune.position.set(0, 1.96, 0.35);
      model.add(rune);
      this.obeliskTemplates.set(side, model);
      return model.clone();
    }
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(this.stone, this.materials[side]);
    mesh.rotation.y = Math.PI / 4;
    const crystal = new THREE.Mesh(this.crystal, this.gold);
    crystal.position.y = 1.18;
    const base = new THREE.Mesh(this.cube, this.slate);
    base.scale.set(1.45, 0.3, 1.45);
    base.rotation.y = Math.PI / 4;
    base.position.y = -0.75;
    mesh.add(base, crystal);
    mesh.castShadow = base.castShadow = crystal.castShadow = true;

    mesh.position.y = 0.9;
    group.add(mesh);
    return group;
  }

  private placeholder(unit: Readonly<Unit>) {
    return this.placeholderFor(unit.card.id, unit.movement, unit.card.count, unit.side);
  }

  private placeholderFor(
    id: string,
    movement: Unit["movement"],
    count: number,
    side: Unit["side"],
  ) {
    if (movement === "air") return this.flyers[side].clone();
    const golem = id === "stone-golem";
    const mesh = new THREE.Mesh(golem ? this.boulder : this.cylinder, this.materials[side]);
    mesh.scale.setScalar(1.6 * (count > 1 ? 0.5 : id === "crossbowman" ? 0.8 : 1));
    mesh.position.y = golem ? 1.26 : 0.45 * mesh.scale.y;
    if (golem) {
      for (const sign of [-1, 1]) {
        const fist = new THREE.Mesh(this.boulder, this.slate);
        fist.scale.setScalar(0.56);
        fist.position.set(sign * 0.65, -0.12, 0.18);
        mesh.add(fist);
      }
      const head = new THREE.Mesh(this.cube, this.slate);
      head.position.y = 0.67;
      head.scale.setScalar(0.58);
      mesh.add(head);
    }
    mesh.traverse((node) => (node.castShadow = true));
    return mesh;
  }

  private index(cell: GridPos): number {
    return cell.row * this.grid.cfg.width + cell.col;
  }

  private refreshColors(): void {
    const overlay = this.placementOverlay;
    overlay.count = 0;
    const matrix = new THREE.Matrix4();
    const { width, height } = this.grid.cfg;
    // Заклинание можно бросить куда угодно — запретной зоны нет.
    const zone = this.showPlacement && this.selected?.type !== "spell";
    for (let i = 0; i < width * height; i++) {
      const footprint = this.footprint.has(i);
      const cell = { col: i % width, row: Math.floor(i / width) };
      // Клетки под бойцами не штрихуем: они всё время меняются и рябят. Призрак сам
      // отодвинется на ближайшее свободное место.
      const forbidden = zone && !this.placementSet.has(i) && !this.grid.crowded(cell);
      if (!footprint && !forbidden) continue;
      const w = cellToWorld(cell, this.grid.cfg);
      overlay.setMatrixAt(overlay.count, matrix.makeTranslation(w.x, 0.03, w.z));
      overlay.setColorAt(overlay.count++, footprint ? FOOTPRINT_TINT : FORBIDDEN_TINT);
    }
    overlay.visible = overlay.count > 0;
    overlay.instanceMatrix.needsUpdate = true;
    if (overlay.instanceColor) overlay.instanceColor.needsUpdate = true;
  }

  /** Точки, которые камера держит в кадре: углы поля и подписи башен. */
  private readonly framePoints: THREE.Vector3[] = [];
  private addTowers(): void {
    for (const tower of this.grid.towers) {
      const cells = rectCells(tower.area);
      const first = cellToWorld(cells[0]!, this.grid.cfg);
      const last = cellToWorld(cells[cells.length - 1]!, this.grid.cfg);
      const root = new THREE.Group();
      const body = new THREE.Group();
      root.add(body);
      const king = tower.kind === "king";
      body.add(towerModel(tower.side, king));
      // Ворота башни смотрят на камеру и у развёрнутого вида.
      if (this.local === "enemy") body.rotation.y = Math.PI;
      const flashy = ownMaterials(body);
      // Рунный кристалл цвета стороны парит над крышей: из него башня стреляет.
      const crystal = new THREE.Group();
      const glowColor = SIDE_GLOW[tower.side];
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(king ? 0.42 : 0.34, 0).scale(1, 1.7, 1),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(glowColor).lerp(WHITE, 0.15) }),
      );
      gem.userData.noOutline = true;
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture(),
          color: glowColor,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      halo.scale.setScalar(king ? 2.2 : 1.8);
      crystal.add(gem, halo);
      crystal.position.y = crystalY(king);
      body.add(crystal);
      root.position.set((first.x + last.x) / 2, 0, (first.z + last.z) / 2);
      const bar = towerBar(tower);
      this.framePoints.push(new THREE.Vector3(root.position.x, bar, root.position.z));
      this.towers.set(tower, {
        root,
        bar,
        flash: flashy,
        crystal,
      });
      const label = document.createElement("span");
      label.className = "tower-hp";
      this.canvas.after(label);
      this.labels.set(tower, label);
      this.scene.add(root);
    }
  }

  /** Экранная точка (CSS-пиксели окна) для точки мира. */
  toScreen(pos: THREE.Vector3): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const p = pos.clone().project(this.camera);
    return {
      x: rect.left + ((p.x + 1) * rect.width) / 2,
      y: rect.top + ((1 - p.y) * rect.height) / 2,
    };
  }

  private readonly size = { w: 0, h: 0, dpr: 0 };
  private sizeChanged = false;
  private quality = 1;
  private frames = 0;
  private framesFrom = 0;
  private smoothSince = 0;
  /** Следит за частотой кадров: если не успеваем, уменьшаем число пикселей. */
  private adapt(now: number) {
    if (!this.framesFrom || document.hidden) {
      this.framesFrom = now;
      this.frames = 0;
      return;
    }
    this.frames++;
    const span = now - this.framesFrom;
    if (span < 1500) return;
    const frame = span / this.frames;
    this.framesFrom = now;
    this.frames = 0;
    if (frame > 21 && this.quality > 0.7) {
      this.quality = Math.max(0.7, this.quality - 0.1);
      this.smoothSince = now;
      this.resize();
    } else if (frame < 15 && this.quality < 1 && now - this.smoothSince > 8000) {
      this.quality = Math.min(1, this.quality + 0.1);
      this.smoothSince = now;
      this.resize();
    } else if (frame >= 15) this.smoothSince = now;
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    Object.assign(this.size, { w, h, dpr: window.devicePixelRatio });
    // Чёткость: на ПК — полное разрешение экрана (не больше ~9 млн пикселей — это 4K).
    // На телефоне — до 2×: на глаз так же чётко, что и 3×, а работы видеокарте в 2,25 раза
    // меньше, и кадры идут ровнее. Если кадры не успевают (см. adapt), чёткость снижается,
    // но не ниже 1,5× — ниже уже видны пиксели.
    const dpr = window.devicePixelRatio;
    const full = Math.min(dpr, PHONE ? 2 : 3, Math.sqrt(9_000_000 / Math.max(1, w * h)));
    this.renderer.setPixelRatio(Math.max(1, Math.min(full, 1.5), full * this.quality));
    this.renderer.setSize(w, h, false);

    const { width, height, cellSize } = this.grid.cfg;
    const pitch = THREE.MathUtils.degToRad(CAMERA_PITCH_DEG);
    // В кадре всё поле и подписи замков. После разрушения камера остаётся на месте.
    const hw = (width * cellSize) / 2,
      hh = (height * cellSize) / 2;
    const corners = [-1, 1].flatMap((x) =>
      [-1, 1].map((z) => new THREE.Vector3(x * hw, 0, z * hh)),
    );
    const view = fitCamera([...corners, ...this.framePoints], pitch, w, h, this.local === "enemy");
    Object.assign(this.camera, view.frame);
    this.camera.near = 0.1;
    this.camera.far = 200;
    this.camera.position.copy(view.position);
    this.camera.lookAt(0, 0, 0);
    this.cameraBase.copy(this.camera.position);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    // Камера неподвижна. Пересчитываем экранные позиции подписей только при изменении размера.
    const rect = this.canvas.getBoundingClientRect();
    for (const [slot, box] of this.towers) {
      const point = box.root.position.clone();
      point.y += box.bar;
      point.project(this.camera);
      const label = this.labels.get(slot)!;
      label.style.left = rect.left + ((point.x + 1) * rect.width) / 2 + "px";
      label.style.top = rect.top + ((1 - point.y) * rect.height) / 2 + "px";
    }
  }
}
