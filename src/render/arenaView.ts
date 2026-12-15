/**
 * Техническая 3D-сцена арены: клетки, башни-заглушки, подсветка зоны размещения,
 * выбор клетки мышью/касанием. Только отображение — правила берутся из src/shared/grid.ts.
 */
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
  type Terrain,
} from "../shared/grid";

const TERRAIN_COLORS: Record<Terrain, number> = {
  ground: 0x7cb35a,
  river: 0x3d8fd6,
  bridge: 0xa97c50,
  blocked: 0x333333,
  tower: 0x8f8a80,
};
const PLACEMENT_TINT = new THREE.Color(0xb6f06b);
const HOVER_COLOR = new THREE.Color(0xffe066);

/** Наклон камеры от горизонта в градусах. Камера не вращается. */
const CAMERA_PITCH_DEG = 55;
const VIEW_MARGIN = 1.5;

function towerBarHeight(box: THREE.BoxGeometry) {
  const { height, depth } = box.parameters;
  return height / 2 + depth / 2 + 0.45;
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
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x1b1f2a);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(6, 20, 10);
    this.scene.add(sun);

    const { width, height } = grid.cfg;
    const geometry = new THREE.BoxGeometry(0.94, 0.1, 0.94);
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
    this.scene.add(this.tiles);
    this.aim.rotation.x = -Math.PI / 2;
    this.aim.visible = false;
    this.aim.renderOrder = 4;
    this.scene.add(this.aim);

    this.placementSet = new Set(grid.placementCells("player").map((c) => this.index(c)));
    this.addTowerPlaceholders();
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
  private readonly towers = new Map<
    TowerSlot,
    THREE.Mesh<THREE.BoxGeometry, THREE.MeshLambertMaterial>
  >();
  private readonly labels = new Map<TowerSlot, HTMLSpanElement>();
  private readonly meshes = new Map<number, THREE.Mesh>();

  private readonly plane = new THREE.PlaneGeometry(1, 1);
  private readonly track = new THREE.MeshBasicMaterial({
    color: 0x101724,
    depthTest: false,
    depthWrite: false,
  });
  private readonly fill = new THREE.MeshBasicMaterial({
    color: 0x54ef88,
    depthTest: false,
    depthWrite: false,
  });
  private readonly bars = new Map<THREE.Mesh, THREE.Mesh>();

  private health(mesh: THREE.Mesh, ratio: number, height: number, width: number): void {
    let fill = this.bars.get(mesh);
    if (!fill) {
      const track = new THREE.Mesh(this.plane, this.track);
      track.quaternion.copy(mesh.quaternion).invert().multiply(this.camera.quaternion);
      track.position.y = height;
      track.scale.set(width, 0.24, 1);
      track.renderOrder = 1;
      fill = new THREE.Mesh(this.plane, this.fill);
      fill.renderOrder = 2;
      track.add(fill);
      mesh.add(track);
      this.bars.set(mesh, fill);
    }
    fill.scale.set(0.94 * ratio, 0.68, 1);
    fill.position.x = (ratio - 1) * 0.47;
  }

  private readonly shadowGeometry = new THREE.CircleGeometry(0.46, 24);
  private readonly shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x101422,
    transparent: true,
    opacity: 0.46,
  });
  private readonly wings = new THREE.ConeGeometry(0.25, 1, 4);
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
    const live = new Set(units.map((u) => u.id));
    for (const b of buildings) {
      live.add(b.id);
      let mesh = this.meshes.get(b.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.stone, this.materials[b.side]);
        mesh.rotation.y = Math.PI / 4;
        const top = new THREE.Mesh(this.crystal, this.gold);
        top.position.y = 1.14;
        mesh.add(top);
        const w = simToWorld(b.pos);
        mesh.position.set(w.x, 0.9, w.z);
        this.meshes.set(b.id, mesh);
        this.scene.add(mesh);
      }
      this.health(mesh, b.hp / b.maxHp, 2.2, 2);
    }
    for (const [id, mesh] of this.meshes) {
      if (live.has(id)) continue;
      this.bars.delete(mesh);
      this.scene.remove(mesh);
      this.meshes.delete(id);
    }
    for (const tower of towers) {
      const slot = tower.slot;
      const box = this.towers.get(slot);
      if (!box) continue;
      if (tower.hp > 0) {
        this.health(
          box,
          tower.hp / tower.maxHp,
          towerBarHeight(box.geometry),
          box.geometry.parameters.width,
        );
        const label = this.labels.get(slot)!;
        if (label.textContent !== String(tower.hp)) label.textContent = String(tower.hp);
        continue;
      }
      this.labels.get(slot)?.remove();
      this.labels.delete(slot);
      this.bars.delete(box);
      this.scene.remove(box);
      box.geometry.dispose();
      box.material.dispose();
      this.towers.delete(slot);
      for (const cell of rectCells(slot.area)) {
        const index = this.index(cell);
        this.baseColors[index]!.setHex(TERRAIN_COLORS[this.grid.terrainAt(cell)]);
      }
    }
    if (this.revision !== this.grid.revision) {
      this.placement();
      this.refreshColors();
    }
    for (const unit of units) {
      let mesh = this.meshes.get(unit.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.cylinder, this.materials[unit.side]);
        const scale =
          unit.card.count > 1
            ? 0.5
            : unit.card.id === "stone-golem"
              ? 1.4
              : unit.card.id === "crossbowman"
                ? 0.8
                : 1;
        mesh.scale.setScalar(scale);
        if (unit.movement === "air") {
          const shadow = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
          shadow.rotation.x = -Math.PI / 2;
          shadow.position.y = -1.97;
          mesh.add(shadow);
          for (const sign of [-1, 1]) {
            const wing = new THREE.Mesh(this.wings, this.gold);
            wing.position.set(sign * 0.58, 0.25, 0);
            wing.rotation.z = -sign * 1.1;
            mesh.add(wing);
          }
        }
        this.meshes.set(unit.id, mesh);
        this.scene.add(mesh);
      }
      this.health(mesh, unit.hp / unit.maxHp, 1.1, 1.2);
      const { previous, pos } = unit;
      const world = simToWorld(
        {
          x: THREE.MathUtils.lerp(previous.x, pos.x, alpha),
          y: THREE.MathUtils.lerp(previous.y, pos.y, alpha),
        },
        unit.movement === "air" ? 2 : 0.45 * mesh.scale.y,
      );
      mesh.position.set(world.x, world.y, world.z);
      // Четыре участника своры делят маршрут, но видны по отдельности.
      if (unit.card.count > 1) {
        mesh.position.x += unit.member % 2 === 0 ? -0.25 : 0.25;
        mesh.position.z += unit.member < 2 ? -0.25 : 0.25;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  private index(cell: GridPos): number {
    return cell.row * this.grid.cfg.width + cell.col;
  }

  private refreshColors(): void {
    const c = new THREE.Color();
    for (let i = 0; i < this.baseColors.length; i++) {
      c.copy(this.baseColors[i] ?? HOVER_COLOR);
      if (this.showPlacement && this.placementSet.has(i)) c.lerp(PLACEMENT_TINT, 0.45);
      if (i === this.hovered || this.footprint.has(i)) c.copy(HOVER_COLOR);
      this.tiles.setColorAt(i, c);
    }
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
  }

  private addTowerPlaceholders(): void {
    for (const tower of this.grid.towers) {
      const cells = rectCells(tower.area);
      const first = cellToWorld(cells[0]!, this.grid.cfg);
      const last = cellToWorld(cells[cells.length - 1]!, this.grid.cfg);
      const h = tower.kind === "king" ? 2.2 : 1.6;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(tower.area.width - 0.3, h, tower.area.height - 0.3),
        new THREE.MeshLambertMaterial({ color: tower.side === "player" ? 0x4a78d9 : 0xd9534a }),
      );
      box.position.set((first.x + last.x) / 2, h / 2, (first.z + last.z) / 2);
      this.towers.set(tower, box);
      const label = document.createElement("span");
      label.className = "tower-hp";
      this.canvas.after(label);
      this.labels.set(tower, label);
      this.scene.add(box);
    }
  }

  private resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);

    const { width, height } = this.grid.cfg;
    const pitch = THREE.MathUtils.degToRad(CAMERA_PITCH_DEG);
    // Высота арены на экране с учётом наклона (глубина × sin + башни × cos).
    const visibleDepth = height * Math.sin(pitch) + 2.5 * Math.cos(pitch) + VIEW_MARGIN * 2;
    const visibleWidth = width + VIEW_MARGIN * 2;
    const aspect = w / h;
    const viewH = Math.max(visibleDepth, visibleWidth / aspect);
    const viewW = viewH * aspect;

    this.camera.left = -viewW / 2;
    this.camera.right = viewW / 2;
    this.camera.top = viewH / 2;
    this.camera.bottom = -viewH / 2;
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
      const point = box.position.clone();
      point.y += towerBarHeight(box.geometry);
      point.project(this.camera);
      const label = this.labels.get(slot)!;
      label.style.left = rect.left + ((point.x + 1) * rect.width) / 2 + "px";
      label.style.top = rect.top + ((1 - point.y) * rect.height) / 2 + "px";
    }
  }
}
