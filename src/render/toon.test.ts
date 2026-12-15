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

it("обводит и двусторонние сетки, но не помеченные тонкие детали", () => {
  const root = new THREE.Group();
  const solid = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial());
  const knight = new THREE.Mesh(
    new THREE.BoxGeometry(),
    new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
  );
  const wing = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshLambertMaterial());
  wing.userData.noOutline = true;
  root.add(solid, knight, wing);
  toonify(root);
  toonify(root);
  expect(solid.children).toHaveLength(1);
  expect(knight.children).toHaveLength(1);
  expect(wing.children).toHaveLength(0);
  expect((solid.material as THREE.Material).userData.rim).toBeGreaterThan(0);
});
