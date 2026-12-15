import * as THREE from "three";
import { cellToWorld, type ArenaConfig } from "../shared/grid";
import type { Models, Prop } from "./models";

export function landscape(scene: THREE.Scene, models: Models, cfg: ArenaConfig) {
  const edge = cfg.width / 2;
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width + 4.2, 0.65, cfg.height + 0.3),
    new THREE.MeshLambertMaterial({ color: 0x42694a }),
  );
  base.position.y = -0.54;
  base.receiveShadow = true;
  scene.add(base);
  const water = new THREE.Mesh(
    new THREE.BoxGeometry(cfg.width + 4.2, 0.035, cfg.riverRows.length),
    new THREE.MeshLambertMaterial({ color: 0x299cc8 }),
  );
  water.position.y = -0.18;
  scene.add(water);
  const post = new THREE.BoxGeometry();
  const wood = new THREE.MeshLambertMaterial({ color: 0x734528 });
  const pieces = new THREE.InstancedMesh(
    post,
    wood,
    cfg.bridgeCols.length * cfg.riverRows.length * 3,
  );
  pieces.castShadow = true;
  let index = 0;
  for (const col of cfg.bridgeCols) {
    const side = cfg.bridgeCols.includes(col - 1) ? 1 : -1;
    for (const row of cfg.riverRows) {
      const point = cellToWorld({ col, row }, cfg);
      const x = point.x + side * 0.46;
      pieces.setMatrixAt(
        index++,
        new THREE.Matrix4()
          .makeScale(0.19, 0.57, 0.19)
          .setPosition(x, 0.15, point.z + Math.sign(point.z) * 0.4),
      );
      pieces.setMatrixAt(
        index++,
        new THREE.Matrix4().makeScale(0.1, 0.1, 1).setPosition(x, 0.25, point.z),
      );
      pieces.setMatrixAt(
        index++,
        new THREE.Matrix4().makeScale(1, 0.01, 0.032).setPosition(point.x, 0.008, point.z),
      );
    }
  }
  scene.add(pieces);

  // Повторяющиеся элементы ландшафта собираем по модели в один вызов отрисовки.
  const batches = new Map<Prop, THREE.Matrix4[]>();
  const place = (id: Prop, x: number, y: number, z: number, size: number, angle: number) => {
    const matrix = new THREE.Matrix4()
      .makeRotationY(angle)
      .scale(new THREE.Vector3().setScalar(size))
      .setPosition(x, y, z);
    const list = batches.get(id) ?? [];
    list.push(matrix);
    batches.set(id, list);
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const z = i * 2 - 15 + side * 0.25;
      const offset = (i + (side + 1)) % 5;
      const x = side * (edge + 1.14 + 0.04 * offset);
      if (Math.abs(z) < 1.5) continue;
      place(
        offset === 0 ? "hill" : offset % 2 ? "tree" : "pine",
        x,
        -0.21,
        z,
        offset === 0 ? 1.72 : 1.1 + 0.12 * offset,
        i * 1.8,
      );
      place("rock", side * (edge + 0.5), -0.2, z + 0.8, 0.48 + offset * 0.08, i);
    }
  }
  for (const [i, col] of [0, 2, 6, 9, 11, 15, 17].entries()) {
    const point = cellToWorld({ col, row: cfg.riverRows[i % 2]! }, cfg);
    place("lily", point.x, -0.13, point.z, 0.7, i);
  }
  for (const [id, matrices] of batches) {
    const prop = models.prop(id, 1, 1.65);
    if (!prop) continue;
    prop.updateMatrixWorld(true);
    prop.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const batch = new THREE.InstancedMesh(node.geometry, node.material, matrices.length);
      matrices.forEach((matrix, i) =>
        batch.setMatrixAt(i, matrix.clone().multiply(node.matrixWorld)),
      );
      batch.castShadow = id !== "lily";
      scene.add(batch);
    });
  }
}
