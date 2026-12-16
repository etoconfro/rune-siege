import * as THREE from "three";
import { cellToWorld, type ArenaConfig } from "../shared/grid";
import type { Models, Prop } from "./models";
import { celMaterial } from "./toon";
import { WATER_LEVEL, decorRandom, riverShape } from "./terrain";

/** Деревья, камни и кувшинки вокруг поля. Земля, вода и мосты — в terrain.ts. */
export function landscape(scene: THREE.Scene, models: Models, cfg: ArenaConfig) {
  const edge = cfg.width / 2;
  const river = riverShape(cfg);
  const rand = decorRandom(5);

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
  // Ближний ряд у бортика.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const z = i * 2 - 15 + side * 0.25;
      const offset = (i + (side + 1)) % 5;
      const x = side * (edge + 1.14 + 0.04 * offset);
      if (Math.abs(z - river.center) < 1.6) continue;
      place(offset % 2 ? "tree" : "pine", x, 0, z, 1.1 + 0.12 * offset, i * 1.8);
      place("rock", side * (edge + 0.62), 0, z + 0.8, 0.42 + offset * 0.07, i);
    }
  }
  // Лес по сторонам: гуще к краю кадра, у реки — просвет.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 130; i++) {
      const x = side * (edge + 2.2 + rand() ** 0.8 * 18);
      const z = (rand() * 2 - 1) * 21;
      if (Math.abs(z - river.center) < 1.9) continue;
      const kind = rand();
      const id: Prop = kind < 0.48 ? "pine" : kind < 0.88 ? "tree" : "rock";
      const size = id === "rock" ? 0.5 + rand() * 0.6 : 1 + rand() * 0.7;
      place(id, x, 0, z, size, rand() * Math.PI * 2);
    }
  }
  // За концами поля — только низкие камни и холмы, чтобы не закрывать замки.
  for (const end of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const x = (rand() * 2 - 1) * (edge + 1);
      const z = end * (cfg.height / 2 + 0.9 + rand() * 3);
      place("rock", x, 0, z, 0.4 + rand() * 0.6, rand() * 6);
    }
  }
  for (const [i, col] of [0, 2, 6, 9, 11, 15, 17].entries()) {
    const point = cellToWorld({ col, row: cfg.riverRows[i % 2]! }, cfg);
    place("lily", point.x, WATER_LEVEL + 0.02, point.z * 0.55, 0.62, i);
  }
  for (const x of [-14, -11.5, 12.5, 16, 19.5]) {
    place("lily", x, WATER_LEVEL + 0.02, river.center + (rand() - 0.5) * 0.9, 0.7, x);
  }
  for (const [id, matrices] of batches) {
    const prop = models.prop(id, 1, 1.65);
    if (!prop) continue;
    prop.updateMatrixWorld(true);
    prop.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const material = Array.isArray(node.material)
        ? node.material.map(celMaterial)
        : celMaterial(node.material);
      const batch = new THREE.InstancedMesh(node.geometry, material, matrices.length);
      matrices.forEach((matrix, i) =>
        batch.setMatrixAt(i, matrix.clone().multiply(node.matrixWorld)),
      );
      batch.castShadow = id !== "lily";
      scene.add(batch);
    });
  }
}
