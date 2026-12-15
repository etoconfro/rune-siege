/** Точка на земле в мировых координатах (x вправо, z к игроку). */
export interface GroundPoint {
  x: number;
  z: number;
}

/**
 * Ближайшая к курсору точка разрешённой зоны. Центры — допустимые клетки размером
 * cellSize. Внутри клетки точка прижимается к её краю с небольшим отступом, чтобы
 * при перетаскивании за границу призрак скользил вдоль неё, а не прыгал по центрам.
 * snapToCenter — для зданий: их ставим ровно по клетке-якорю.
 */
export function nearestAllowed(
  point: GroundPoint,
  centers: readonly GroundPoint[],
  cellSize = 1,
  snapToCenter = false,
): GroundPoint | null {
  const half = cellSize / 2 - 0.01;
  let best: GroundPoint | null = null;
  let bestDistance = Infinity;
  for (const c of centers) {
    const x = snapToCenter ? c.x : Math.min(c.x + half, Math.max(c.x - half, point.x));
    const z = snapToCenter ? c.z : Math.min(c.z + half, Math.max(c.z - half, point.z));
    const d = (x - point.x) ** 2 + (z - point.z) ** 2;
    if (d < bestDistance) {
      bestDistance = d;
      best = { x, z };
    }
  }
  return best;
}
