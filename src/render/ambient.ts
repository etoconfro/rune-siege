import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ArenaConfig } from "../shared/grid";
import { decorRandom } from "./terrain";

/**
 * Живой фон: бабочки порхают над травой и у края поля. Только украшение, на бой не влияет.
 * Все бабочки — один InstancedMesh; взмах крыльев — сжатие по ширине, так дёшево.
 */
export class Butterflies {
  private readonly mesh: THREE.InstancedMesh;
  private readonly flock: {
    x: number;
    z: number;
    phase: number[];
    speed: number;
    wander: number;
  }[] = [];
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, cfg: ArenaConfig, count = 10) {
    const rand = decorRandom(17);
    // Два крыла-лепестка по бокам от тела, в плоскости земли.
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.08, 0.2, 0.28, 0.2, 0.24, 0.02);
    shape.bezierCurveTo(0.26, -0.1, 0.12, -0.18, 0, 0);
    const right = new THREE.ShapeGeometry(shape, 6);
    // Зеркальная копия выворачивает треугольники; DoubleSide это скрывает.
    const left = right.clone().scale(-1, 1, 1);
    const wings = mergeGeometries([right, left])!;
    wings.rotateX(-Math.PI / 2).scale(1.7, 1.7, 1.7);
    this.mesh = new THREE.InstancedMesh(
      wings,
      new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x332a10 }),
      count,
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    const colors = [0xfff3b8, 0xffffff, 0x9fd4ff, 0xffb347, 0xf7a8d8];
    const edge = cfg.width / 2;
    for (let i = 0; i < count; i++) {
      // Половина у бортика и в лесу, половина над полем.
      const outside = i % 2 === 0;
      const side = rand() < 0.5 ? -1 : 1;
      this.flock.push({
        x: outside ? side * (edge + 0.5 + rand() * 3) : (rand() * 2 - 1) * (edge - 2),
        z: (rand() * 2 - 1) * (cfg.height / 2 - 2),
        phase: [rand() * 9, rand() * 9, rand() * 9, rand() * 9],
        speed: 0.7 + rand() * 0.6,
        wander: outside ? 1.6 : 2.6,
      });
      this.mesh.setColorAt(i, new THREE.Color(colors[i % colors.length]));
    }
    scene.add(this.mesh);
  }

  private place(b: (typeof this.flock)[number], t: number, out: THREE.Vector3) {
    const [p0, p1, p2, p3] = b.phase as [number, number, number, number];
    const s = t * b.speed;
    return out.set(
      b.x + Math.sin(s * 0.45 + p0) * b.wander + Math.sin(s * 1.7 + p1) * 0.45,
      0.85 + Math.sin(s * 2.3 + p2) * 0.3 + Math.sin(s * 5.1 + p3) * 0.08,
      b.z + Math.cos(s * 0.37 + p1) * b.wander + Math.sin(s * 1.3 + p3) * 0.45,
    );
  }

  private readonly here = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  update(seconds: number) {
    this.flock.forEach((b, i) => {
      const p = this.place(b, seconds, this.here);
      const q = this.place(b, seconds + 0.05, this.ahead);
      const d = this.dummy;
      d.position.copy(p);
      d.rotation.set(0, Math.atan2(q.x - p.x, q.z - p.z), 0);
      // Крылья то раскрыты, то сложены: сжатие по ширине.
      const flap = Math.abs(Math.sin(seconds * 17 * b.speed + b.phase[0]!));
      d.scale.set(0.15 + 0.85 * flap, 1, 1);
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
