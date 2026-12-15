import * as THREE from "three";
import type { Side } from "../shared/grid";

/** Круглое пятно с мягким краем (альфа в текстуре). */
function blobTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.6)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

// Полоски и кольца не зависят от поворота и масштаба персонажа.
export class Indicators {
  private readonly matrix = new THREE.Object3D();
  private bars: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private shadows: THREE.InstancedMesh;
  private readonly outline = new THREE.Color(0x101724);
  private readonly hp = { player: new THREE.Color(0x4fb2ff), enemy: new THREE.Color(0xff5243) };
  private readonly colors = { player: new THREE.Color(0x2a6dff), enemy: new THREE.Color(0xff3a2a) };
  private readonly dark = new THREE.Color(0xffffff);
  private readonly trailColor = new THREE.Color(0xfff2c4);
  private readonly faint = new THREE.Color(0x777777);

  constructor(
    private readonly scene: THREE.Scene,
    private camera: THREE.Camera,
  ) {
    this.bars = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(),
      new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }),
      128,
    );
    this.bars.renderOrder = 2;
    this.rings = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.72, 1, 32),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }),
      64,
    );
    // Мягкое пятно тени под бойцом: связывает его с землёй даже вне солнечной тени.
    this.shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        map: blobTexture(),
        transparent: true,
        depthWrite: false,
        color: 0x000000,
        opacity: 0.42,
      }),
      64,
    );
    this.shadows.renderOrder = 1;
    this.attach(this.bars);
    this.attach(this.rings);
    this.attach(this.shadows);
  }

  private attach(mesh: THREE.InstancedMesh) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(mesh);
  }

  private reserve(mesh: THREE.InstancedMesh, required: number) {
    if (required <= mesh.instanceMatrix.count) return mesh;
    const next = new THREE.InstancedMesh(mesh.geometry, mesh.material, required * 2);
    next.renderOrder = mesh.renderOrder;
    next.renderOrder = mesh.renderOrder;
    mesh.removeFromParent();
    mesh.dispose();
    this.attach(next);
    return next;
  }

  begin(units: number, structures: number) {
    this.rings = this.reserve(this.rings, units);
    this.shadows = this.reserve(this.shadows, units);
    this.bars = this.reserve(this.bars, (units + structures) * 3);
    this.bars.count = this.rings.count = this.shadows.count = 0;
  }
  private add(mesh: THREE.InstancedMesh, color: THREE.Color) {
    this.matrix.updateMatrix();
    mesh.setMatrixAt(mesh.count, this.matrix.matrix);
    mesh.setColorAt(mesh.count++, color);
  }
  health(
    pos: THREE.Vector3,
    ratio: number,
    height: number,
    width: number,
    side: Side,
    lag = ratio,
  ) {
    const m = this.matrix;
    m.quaternion.copy(this.camera.quaternion);
    m.position.copy(pos);
    m.position.y += height;
    m.scale.set(width, 0.21, 1);
    this.add(this.bars, this.outline);
    const x = m.position.x;
    if (lag > ratio) {
      m.position.x = x + (lag - 1) * width * 0.47;
      m.scale.set(0.94 * lag * width, 0.13, 1);
      this.add(this.bars, this.trailColor);
    }
    m.position.x = x + (ratio - 1) * width * 0.47;
    m.scale.set(0.94 * ratio * width, 0.13, 1);
    this.add(this.bars, this.hp[side]);
  }
  shadow(pos: THREE.Vector3, radius: number, air: boolean) {
    const m = this.matrix;
    m.rotation.set(0, 0, 0);
    m.position.set(pos.x, 0.03, pos.z);
    m.scale.setScalar(radius);
    this.add(this.shadows, air ? this.faint : this.dark);
  }
  ring(pos: THREE.Vector3, side: Side, radius: number) {
    const m = this.matrix;
    m.rotation.set(-Math.PI / 2, 0, 0);
    m.position.copy(pos);
    m.position.y = 0.027;
    m.scale.setScalar(radius);
    this.add(this.rings, this.colors[side]);
  }
  finish() {
    for (const mesh of [this.bars, this.rings, this.shadows]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
