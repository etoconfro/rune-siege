import { expect, it } from "vitest";
import { Color, PerspectiveCamera, Vector3 } from "three";
import { fitCamera } from "./arenaView";
import { griffinPlaceholder } from "./models";

it.each([
  [1280, 582],
  [375, 584],
])("поле и верхняя подпись помещаются при ширине %i", (width, height) => {
  // Размеры холста без верхней строки и руки карт.
  const pitch = (56 * Math.PI) / 180;
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((z) => new Vector3(x * 9, 0, z * 16)));
  const bar = new Vector3(0, 5.7, -13);
  const view = fitCamera([...corners, bar], pitch, 34, width, height);
  const camera = new PerspectiveCamera(34, width / height, 0.5, 300);
  camera.position.copy(view.position);
  camera.lookAt(view.target);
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
  // Поле занимает кадр плотно: по ширине или по высоте не остаётся лишнего места.
  const near = px(corners[1]!),
    farLeft = px(corners[0]!),
    nearRight = px(corners[3]!);
  const fillsWidth = nearRight.x - near.x > width - 2;
  const fillsHeight = near.y - px(bar).y > height - 22 - 5 - 2;
  expect(fillsWidth || fillsHeight).toBe(true);
  // Перспектива: ближний край поля шире дальнего.
  expect(nearRight.x - near.x).toBeGreaterThan(px(corners[2]!).x - farLeft.x);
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
