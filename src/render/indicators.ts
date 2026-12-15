import * as THREE from "three";
import type { Side } from "../shared/grid";

// Полоски и кольца не зависят от поворота и масштаба персонажа.
export class Indicators {
  private readonly matrix = new THREE.Object3D();
  private bars: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private readonly outline = new THREE.Color(0x101724);
  private readonly hp = new THREE.Color(0x54ef88);
  private readonly colors = { player: new THREE.Color(0x1254ff), enemy: new THREE.Color(0xff2018) };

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
      new THREE.MeshBasicMaterial(),
      64,
    );
    this.attach(this.bars);
    this.attach(this.rings);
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
    mesh.removeFromParent();
    mesh.dispose();
    this.attach(next);
    return next;
  }

  begin(units: number, structures: number) {
    this.rings = this.reserve(this.rings, units);
    this.bars = this.reserve(this.bars, (units + structures) * 2);
    this.bars.count = this.rings.count = 0;
  }
  private add(mesh: THREE.InstancedMesh, color: THREE.Color) {
    this.matrix.updateMatrix();
    mesh.setMatrixAt(mesh.count, this.matrix.matrix);
    mesh.setColorAt(mesh.count++, color);
  }
  health(pos: THREE.Vector3, ratio: number, height: number, width: number) {
    const m = this.matrix;
    m.quaternion.copy(this.camera.quaternion);
    m.position.copy(pos);
    m.position.y += height;
    m.scale.set(width, 0.21, 1);
    this.add(this.bars, this.outline);
    m.position.x += (ratio - 1) * width * 0.47;
    m.scale.set(0.94 * ratio * width, 0.13, 1);
    this.add(this.bars, this.hp);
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
    for (const mesh of [this.bars, this.rings]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
