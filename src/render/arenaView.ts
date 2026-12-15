import { griffinPlaceholder, type Actor, type Models } from "./models";
import { Indicators } from "./indicators";
import { landscape } from "./scenery";
import { facing, targetPosition } from "./facing";
import type { BattleGrid } from "../sim/navigation";
import type { Tower } from "../sim/combat";
import type { Card } from "../sim/cards";
import type { Building, Spell } from "../sim/structures";
import type { Unit } from "../sim/units";
import * as THREE from "three";
import {
  type TowerSlot,
  buildingFootprint,
  cellCenter,
  cellToWorld,
  rectCells,
  simToWorld,
  worldToCell,
  type GridPos,
  type SimPos,
  type Terrain,
} from "../shared/grid";

const TERRAIN_COLORS: Record<Terrain, number> = {
  ground: 0x68ac61,
  river: 0x299cc8,
  bridge: 0xc98a54,
  blocked: 0x333333,
  tower: 0x859061,
};
const PLACEMENT_TINT = new THREE.Color(0xb6f06b);
const HOVER_COLOR = new THREE.Color(0xffe066);

/** Наклон камеры от горизонта в градусах. Камера не вращается. */
const CAMERA_PITCH_DEG = 45;

function towerBar(slot: TowerSlot) {
  return slot.kind === "king" ? 5.05 : 3.95;
}

/** Границы неподвижной камеры. Отступы под текст задаются в экранных пикселях. */
export function arenaFrame(
  width: number,
  height: number,
  pitch: number,
  highestBar: number,
  w: number,
  h: number,
) {
  const half = (height * Math.sin(pitch)) / 2;
  const upper = Math.max(half, highestBar);
  const label = 22,
    bottomPadding = 5;
  const scale = Math.min(w / width, Math.max(1, h - label - bottomPadding) / (upper + half));
  const center = (upper - half + (label - bottomPadding) / scale) / 2;
  return {
    left: -w / (2 * scale),
    right: w / (2 * scale),
    top: center + h / (2 * scale),
    bottom: center - h / (2 * scale),
  };
}

interface Pawn {
  root: THREE.Group;
  actor?: Actor;
  dying?: number;
  readyAt: number;
}

export interface CellPick {
  cell: GridPos;
  world: THREE.Vector3;
}

export class ArenaView {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera();
  private readonly tiles: THREE.InstancedMesh;
  private readonly placementOverlay: THREE.InstancedMesh;
  private readonly baseColors: THREE.Color[] = [];
  private readonly placementSet: Set<number>;
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private showPlacement = false;
  private selected: Card | null = null;
  private revision = -1;
  private footprint = new Set<number>();
  private hovered: number | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly grid: BattleGrid,
    private readonly models: Models,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x182b37);

    this.scene.add(new THREE.HemisphereLight(0xfff9ef, 0x94a6c0, 1.95));
    const sun = new THREE.DirectionalLight(0xfff1cd, 1.92);
    sun.position.set(-8, 24, 10);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, {
      left: -21,
      right: 21,
      top: 21,
      bottom: -21,
      near: 0.5,
      far: 56,
    });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 2;
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.0003;
    landscape(this.scene, models, grid.cfg);
    this.scene.add(sun);

    const { width, height } = grid.cfg;
    const geometry = new THREE.BoxGeometry(0.982, 0.1, 0.982);
    const material = new THREE.MeshLambertMaterial();
    this.tiles = new THREE.InstancedMesh(geometry, material, width * height);
    const m = new THREE.Matrix4();
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const i = this.index({ col, row });
        const w = cellToWorld({ col, row }, grid.cfg);
        const terrain = grid.terrainAt({ col, row });
        const y = terrain === "river" ? -0.15 : 0;
        m.makeTranslation(w.x, y - 0.05, w.z);
        this.tiles.setMatrixAt(i, m);
        this.baseColors[i] = new THREE.Color(TERRAIN_COLORS[terrain]);
      }
    }
    this.tiles.receiveShadow = true;
    this.scene.add(this.tiles);
    // При низком ракурсе крыши могут скрывать клетки. Подсветка видна и поверх них.
    this.placementOverlay = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.38,
        depthTest: false,
        depthWrite: false,
      }),
      width * height,
    );
    this.placementOverlay.frustumCulled = false;
    this.scene.add(this.placementOverlay);
    this.aim.rotation.x = -Math.PI / 2;
    this.aim.visible = false;
    this.aim.renderOrder = 4;
    this.scene.add(this.aim);

    this.placementSet = new Set(grid.placementCells("player").map((c) => this.index(c)));
    this.addTowers();
    this.refreshColors();

    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  private placement() {
    this.revision = this.grid.revision;
    this.placementSet.clear();
    for (let row = 0; row < this.grid.cfg.height; row++)
      for (let col = 0; col < this.grid.cfg.width; col++) {
        const c = { col, row };
        if (
          this.selected
            ? this.grid.canPlay(this.selected, cellCenter(c, this.grid.cfg), "player")
            : this.grid.canPlaceUnit(c, "player")
        )
          this.placementSet.add(this.index(c));
      }
  }

  setShowPlacement(show: boolean, card: Card | null = null): void {
    this.selected = card;
    this.aim.visible = false;
    this.footprint.clear();
    this.placement();
    this.showPlacement = show;
    this.refreshColors();
  }

  /** Экранные координаты (px внутри canvas) → клетка. null, если мимо арены. */
  pick(clientX: number, clientY: number): CellPick | null {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    const cell = worldToCell({ x: hit.x, y: hit.y, z: hit.z }, this.grid.cfg);
    return cell ? { cell, world: hit } : null;
  }

  setHovered(hit: CellPick | null): void {
    const cell = hit?.cell;
    this.aim.visible = false;
    if (hit && this.selected?.type === "spell") {
      this.aim.position.set(hit.world.x, 0.04, hit.world.z);
      this.aim.scale.setScalar(this.selected.spell.radius);
      this.aim.visible = true;
    }
    this.footprint.clear();
    if (cell && this.selected?.type === "building" && this.placementSet.has(this.index(cell))) {
      for (const c of rectCells(buildingFootprint(cell, this.selected.building.size)))
        this.footprint.add(this.index(c));
    }
    this.hovered = cell ? this.index(cell) : null;
    this.refreshColors();
  }

  private readonly cylinder = new THREE.CylinderGeometry(0.36, 0.36, 0.9, 20);
  private readonly materials = {
    player: new THREE.MeshLambertMaterial({ color: 0x205aff }),
    enemy: new THREE.MeshLambertMaterial({ color: 0xff3420 }),
  };
  private readonly towers = new Map<TowerSlot, { root: THREE.Group; bar: number }>();
  private readonly labels = new Map<TowerSlot, HTMLSpanElement>();
  private readonly pawns = new Map<number, Pawn>();
  private readonly obelisks = new Map<number, THREE.Object3D>();
  private readonly indicators = new Indicators(this.scene, this.camera);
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
  private readonly ring = new THREE.RingGeometry(0.92, 1, 48);
  private readonly aim = new THREE.Mesh(
    this.ring,
    new THREE.MeshBasicMaterial({
      color: 0xffe09c,
      transparent: true,
      opacity: 0.85,
      depthTest: false,
    }),
  );
  private readonly disk = new THREE.CircleGeometry(1, 48);
  private readonly markers = new Map<
    number,
    { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; start?: number }
  >();

  private effects(spells: readonly Spell[]) {
    for (const spell of spells) {
      if (this.markers.has(spell.id)) continue;
      const mesh = new THREE.Mesh(
        this.ring,
        new THREE.MeshBasicMaterial({ color: 0xff5b12, transparent: true, depthTest: false }),
      );
      const w = simToWorld(spell.pos);
      mesh.position.set(w.x, 0.04, w.z);
      mesh.rotation.x = -Math.PI / 2;
      mesh.scale.setScalar(spell.effect.radius);
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      this.markers.set(spell.id, { mesh });
    }
    const now = performance.now();
    for (const [id, marker] of this.markers) {
      if (spells.some((s) => s.id === id)) continue;
      const { mesh } = marker;
      marker.start ??= now;
      mesh.geometry = this.disk;
      mesh.material.color.setHex(0xffcf59);
      mesh.material.opacity = Math.max(0, 1 - (now - marker.start) / 280);
      if (!mesh.material.opacity) {
        this.scene.remove(mesh);
        mesh.material.dispose();
        this.markers.delete(id);
      }
    }
  }

  render(
    units: readonly Readonly<Unit>[],
    towers: readonly Readonly<Tower>[],
    buildings: readonly Readonly<Building>[],
    spells: readonly Spell[],
    alpha: number,
  ): void {
    this.effects(spells);
    const now = performance.now();
    const delta = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    this.indicators.begin(units.length, towers.length + buildings.length);
    for (const [id, mesh] of this.obelisks) {
      if (!buildings.some((b) => b.id === id)) {
        mesh.removeFromParent();
        this.obelisks.delete(id);
      }
    }
    for (const b of buildings) {
      let mesh = this.obelisks.get(b.id);
      if (!mesh) {
        mesh = this.obelisk(b.side);
        const w = simToWorld(b.pos);
        mesh.position.set(w.x, 0, w.z);
        this.obelisks.set(b.id, mesh);
        this.scene.add(mesh);
      }
      this.indicators.health(mesh.position, b.hp / b.maxHp, 3.5, 2);
    }
    for (const tower of towers) {
      const slot = tower.slot;
      const visual = this.towers.get(slot);
      if (!visual) continue;
      const { root, bar } = visual;
      const label = this.labels.get(slot)!;
      if (tower.hp > 0) {
        this.indicators.health(root.position, tower.hp / tower.maxHp, bar, slot.area.width - 0.3);
        if (label.textContent !== String(tower.hp)) label.textContent = String(tower.hp);
        continue;
      }
      label.remove();
      this.labels.delete(slot);
      this.towers.delete(slot);
      root.removeFromParent();
      const ruins = this.models.prop("ruins", slot.area.width * 0.84, 0.42);
      if (ruins) {
        ruins.position.copy(root.position);
        this.scene.add(ruins);
        this.ruins.push(ruins);
      }
      for (const cell of rectCells(slot.area))
        this.baseColors[this.index(cell)]!.setHex(TERRAIN_COLORS[this.grid.terrainAt(cell)]);
    }
    for (const ruin of this.ruins) ruin.visible = !this.showPlacement;
    if (this.revision !== this.grid.revision) {
      this.placement();
      this.refreshColors();
    }
    const alive = new Set(units.map((u) => u.id));
    for (const [id, pawn] of this.pawns) {
      if (alive.has(id)) continue;
      if (pawn.actor) {
        if (pawn.dying === undefined) {
          pawn.dying = now;
          pawn.actor.die();
        }
        if (now - pawn.dying < 1000) {
          pawn.actor.updateDeath(delta);
          continue;
        }
        pawn.actor.dispose();
      }
      pawn.root.removeFromParent();
      this.pawns.delete(id);
    }
    for (const unit of units) {
      let pawn = this.pawns.get(unit.id);
      if (!pawn) {
        const root = new THREE.Group();
        const actor = this.models.actor(unit.card.id);
        root.add(actor?.body ?? this.placeholder(unit));
        root.rotation.y = unit.side === "player" ? Math.PI : 0;
        this.scene.add(root);
        pawn = { root, actor, readyAt: 0 };
        this.pawns.set(unit.id, pawn);
      }
      const { root, actor } = pawn;
      const { previous, pos } = unit;
      const moving = previous.x !== pos.x || previous.y !== pos.y;
      if (unit.readyAt > pawn.readyAt) {
        const target =
          this.directions.get(unit.id) ?? targetPosition(unit, units, towers, buildings);
        if (target) root.rotation.y = facing(pos, target, root.rotation.y);
        pawn.readyAt = unit.readyAt;
      } else if (moving) root.rotation.y = facing(previous, pos, root.rotation.y);
      actor?.update(delta, moving, unit.readyAt, unit.speed);
      const air = unit.movement === "air";
      const rat = unit.card.count > 1;
      const golem = unit.card.id === "stone-golem";
      const w = simToWorld(
        {
          x: THREE.MathUtils.lerp(previous.x, pos.x, alpha),
          y: THREE.MathUtils.lerp(previous.y, pos.y, alpha),
        },
        air ? 2.25 : 0,
      );
      root.position.set(w.x, w.y, w.z);
      if (rat) {
        root.position.x += unit.member % 2 === 0 ? -0.49 : 0.49;
        root.position.z += unit.member < 2 ? -0.57 : 0.57;
      }
      this.indicators.ring(root.position, unit.side, rat ? 0.49 : golem ? 1.34 : 0.99);
      this.indicators.health(
        root.position,
        unit.hp / unit.maxHp,
        rat ? 1.1 : golem ? 4.3 : air ? 2.28 : 3.57,
        rat ? 0.84 : golem ? 2.35 : 1.75,
      );
    }
    this.directions.clear();
    this.indicators.finish();
    this.renderer.render(this.scene, this.camera);
  }

  private readonly ruins: THREE.Group[] = [];
  private readonly directions = new Map<number, SimPos>();
  beforeTick(
    units: readonly Unit[],
    towers: readonly Tower[],
    buildings: readonly Building[],
    tick: number,
  ) {
    // После смертельного удара цель уже исчезнет из массива симуляции.
    for (const u of units) {
      if (u.readyAt > tick) continue;
      const target = targetPosition(u, units, towers, buildings);
      if (target) this.directions.set(u.id, target);
    }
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
      return model;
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
    if (unit.movement === "air") return this.flyers[unit.side].clone();
    const golem = unit.card.id === "stone-golem";
    const mesh = new THREE.Mesh(golem ? this.boulder : this.cylinder, this.materials[unit.side]);
    mesh.scale.setScalar(
      1.6 * (unit.card.count > 1 ? 0.5 : unit.card.id === "crossbowman" ? 0.8 : 1),
    );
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
    const c = new THREE.Color();
    const overlay = this.placementOverlay;
    overlay.count = 0;
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < this.baseColors.length; i++) {
      c.copy(this.baseColors[i] ?? HOVER_COLOR);
      const col = i % this.grid.cfg.width,
        row = Math.floor(i / this.grid.cfg.width);
      if ((col + row) % 2 === 0) c.multiplyScalar(0.925);
      const hovered = i === this.hovered || this.footprint.has(i);
      if (this.showPlacement && (hovered || this.placementSet.has(i))) {
        const w = cellToWorld({ col, row }, this.grid.cfg);
        overlay.setMatrixAt(overlay.count, matrix.makeTranslation(w.x, 0, w.z));
        overlay.setColorAt(overlay.count++, hovered ? HOVER_COLOR : PLACEMENT_TINT);
      }
      if (hovered) c.copy(HOVER_COLOR);
      this.tiles.setColorAt(i, c);
    }
    overlay.visible = overlay.count > 0;
    overlay.instanceMatrix.needsUpdate = true;
    if (overlay.instanceColor) overlay.instanceColor.needsUpdate = true;
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
  }

  private highestBar = 0;
  private addTowers(): void {
    for (const tower of this.grid.towers) {
      const cells = rectCells(tower.area);
      const first = cellToWorld(cells[0]!, this.grid.cfg);
      const last = cellToWorld(cells[cells.length - 1]!, this.grid.cfg);
      const root = new THREE.Group();
      const size = tower.area.width;
      const king = tower.kind === "king";
      const height = king ? 4.4 : 3.35;
      const model = this.models.prop(`${tower.side}${tower.kind}`, size * 0.93, height);
      if (model) {
        if (tower.side === "player") model.rotation.y = Math.PI;
        root.add(model);
      } else {
        const box = new THREE.Mesh(this.cube, this.materials[tower.side]);
        const h = king ? 2.2 : 1.6;
        box.scale.set(size - 0.3, h, size - 0.3);
        box.position.y = h / 2;
        box.castShadow = true;
        root.add(box);
      }
      const flag = this.models.prop(`${tower.side}Flag`, 1.05);
      if (flag) {
        const sign = tower.lane === "left" ? -1 : 1;
        flag.rotation.y = (-sign * Math.PI) / 2;
        flag.position.set(sign * (size / 2 - 0.43), 0, size / 2 - 0.35);
        root.add(flag);
      }
      root.position.set((first.x + last.x) / 2, 0, (first.z + last.z) / 2);
      const pitch = THREE.MathUtils.degToRad(CAMERA_PITCH_DEG);
      const bar = towerBar(tower);
      this.highestBar = Math.max(
        this.highestBar,
        bar * Math.cos(pitch) - root.position.z * Math.sin(pitch),
      );
      this.towers.set(tower, { root, bar });
      const label = document.createElement("span");
      label.className = "tower-hp";
      this.canvas.after(label);
      this.labels.set(tower, label);
      this.scene.add(root);
    }
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);

    const { width, height } = this.grid.cfg;
    const pitch = THREE.MathUtils.degToRad(CAMERA_PITCH_DEG);
    // Верх кадра учитывает подписи замков. После разрушения камера остаётся на месте.
    const frame = arenaFrame(
      width * this.grid.cfg.cellSize,
      height * this.grid.cfg.cellSize,
      pitch,
      this.highestBar,
      w,
      h,
    );
    Object.assign(this.camera, frame);
    this.camera.near = 0.1;
    this.camera.far = 200;
    const dist = 60;
    this.camera.position.set(0, dist * Math.sin(pitch), dist * Math.cos(pitch));
    this.camera.lookAt(0, 0, 0);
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
