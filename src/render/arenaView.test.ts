import { expect, it } from "vitest";
import { Color, OrthographicCamera, Vector3 } from "three";
import { fitCamera } from "./arenaView";
import { griffinPlaceholder } from "./models";

it.each([
  [1280, 582],
  [375, 584],
])("поле и верхняя подпись помещаются при ширине %i", (width, height) => {
  // Размеры холста без верхней строки и руки карт.
  const pitch = (60 * Math.PI) / 180;
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((z) => new Vector3(x * 9, 0, z * 16)));
  const bar = new Vector3(0, 5.7, -13);
  const view = fitCamera([...corners, bar], pitch, width, height);
  const camera = new OrthographicCamera();
  Object.assign(camera, view.frame);
  camera.position.copy(view.position);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  const px = (v: Vector3) => {
    const p = v.clone().project(camera);
    return { x: ((p.x + 1) * width) / 2, y: ((1 - p.y) * height) / 2 };
  };
  for (const c of corners) {
    const p = px(c);
    expect(p.x).toBeGreaterThanOrEqual(-0.5);
    expect(p.x).toBeLessThanOrEqual(width + 0.5);
    expect(p.y).toBeLessThanOrEqual(height - 4.9);
  }
  expect(px(bar).y).toBeGreaterThanOrEqual(21.9);
  // Ровная камера: ближний и дальний края поля одной ширины.
  const farWidth = px(corners[2]!).x - px(corners[0]!).x;
  const nearWidth = px(corners[3]!).x - px(corners[1]!).x;
  expect(nearWidth).toBeCloseTo(farWidth);
  // Поле занимает кадр плотно: упирается в края по ширине или по высоте.
  const fillsHeight = px(corners[1]!).y - px(bar).y > height - 22 - 5 - 1;
  expect(nearWidth > width - 1 || fillsHeight).toBe(true);
});

it("грифон сохраняет два цвета и общую геометрию без отдельных объектов для крыльев", () => {
  const model = griffinPlaceholder(new Color(0x205aff));
  const copy = model.clone();
  expect(copy.geometry).toBe(model.geometry);
  expect(copy.material).toBe(model.material);
  expect(copy.children).toHaveLength(0);
  expect(copy.castShadow).toBe(true);
  const color = copy.geometry.getAttribute("color");
  expect(color.getX(0)).not.toBe(color.getX(color.count - 1));
});
