import { expect, it } from "vitest";
import * as THREE from "three";
import { outlineGeometry, toonify } from "./toon";

it("обводка куба не рвётся: нормали в углу сглажены по диагонали", () => {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const smooth = outlineGeometry(box).getAttribute("outlineNormal");
  const position = box.getAttribute("position");
  const n = new THREE.Vector3(smooth.getX(0), smooth.getY(0), smooth.getZ(0));
  const corner = new THREE.Vector3(position.getX(0), position.getY(0), position.getZ(0));
  expect(n.angleTo(corner.normalize())).toBeLessThan(1e-3);
  expect(outlineGeometry(box)).toBe(outlineGeometry(box));
});

it("обводит обычные сетки и пропускает двусторонние", () => {
  const root = new THREE.Group();
  const solid = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial());
  const wing = new THREE.Mesh(
    new THREE.PlaneGeometry(),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
  );
  root.add(solid, wing);
  toonify(root);
  toonify(root);
  expect(solid.children).toHaveLength(1);
  expect(wing.children).toHaveLength(0);
  expect((solid.material as THREE.Material).userData.rim).toBeGreaterThan(0);
});
