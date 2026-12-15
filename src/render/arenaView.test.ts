import { expect, it } from "vitest";
import { Color } from "three";
import { arenaFrame } from "./arenaView";
import { griffinPlaceholder } from "./models";

it.each([
  [1280, 582],
  [375, 584],
])("поле и верхняя подпись помещаются при ширине %i", (width, height) => {
  // Размеры холста без верхней строки и руки карт.
  const pitch = Math.PI / 4;
  const edge = 16 * Math.sin(pitch);
  const bar = 13 * Math.sin(pitch) + 5.05 * Math.cos(pitch);
  const frame = arenaFrame(18, 32, pitch, bar, width, height);
  const pixels = width / (frame.right - frame.left);
  expect((frame.top - frame.bottom) * pixels).toBeCloseTo(height);
  expect(frame.left).toBeLessThanOrEqual(-9);
  expect(frame.right).toBeGreaterThanOrEqual(9);
  expect((frame.top - bar) * pixels).toBeGreaterThanOrEqual(21.99);
  expect((-edge - frame.bottom) * pixels).toBeGreaterThanOrEqual(4.99);
  if (width === 375) expect(18 * pixels).toBeCloseTo(width);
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
