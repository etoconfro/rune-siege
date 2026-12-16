import { expect, it } from "vitest";
import { BoxGeometry, Matrix4, MeshBasicMaterial, Scene, Vector3 } from "three";
import { Particles } from "./effects";

it.each([1 / 60, 1 / 10])(
  "обломок отскакивает, лежит без дрожания и освобождает место (шаг %f)",
  (dt) => {
    const scene = new Scene();
    const pool = new Particles(scene, new BoxGeometry(), new MeshBasicMaterial(), 1, false);
    const emit = (x: number) =>
      pool.spawn(new Vector3(x, 1, 0), new Vector3(1, 0, 0), 0xffffff, 5, 1, { gravity: 14 });
    const matrix = new Matrix4();
    const pos = new Vector3();
    const read = () => {
      pool.mesh.getMatrixAt(0, matrix);
      return pos.setFromMatrixPosition(matrix);
    };
    emit(1);
    let min = 1,
      rebound = false;
    for (let i = 0; i < Math.round(2 / dt); i++) {
      pool.update(dt);
      const { y } = read();
      expect(y).toBeGreaterThan(0);
      if (y > min + 0.01) rebound = true;
      min = Math.min(min, y);
    }
    expect(rebound).toBe(true);
    const stopped = matrix.clone();
    pool.update(dt);
    read();
    expect(matrix.equals(stopped)).toBe(true);
    emit(4);
    emit(7);
    pool.update(dt);
    expect(pool.mesh.count).toBe(1);
    expect(read().x).toBeGreaterThan(7);
    expect(scene.children).toHaveLength(1);
    pool.update(6);
    expect(pool.mesh.count).toBe(0);
  },
);
