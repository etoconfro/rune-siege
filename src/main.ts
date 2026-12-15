import { ArenaView } from "./render/arenaView";
import { ArenaGrid, cellCenter, type GridPos } from "./shared/grid";

declare const __APP_VERSION__: string;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const status = $<HTMLSpanElement>("status");
const info = $<HTMLDivElement>("cell-info");
$<HTMLSpanElement>("version").textContent = `v${__APP_VERSION__}`;

try {
  const grid = new ArenaGrid();
  const view = new ArenaView($<HTMLCanvasElement>("scene"), grid);

  const describe = (cell: GridPos): string => {
    const c = cellCenter(cell, grid.cfg);
    return [
      `клетка   col ${cell.col}, row ${cell.row}`,
      `центр    x ${c.x}, y ${c.y}`,
      `тип      ${grid.terrainAt(cell)}`,
      `проход   ${grid.isWalkable(cell) ? "да" : "нет"}`,
      `игрок    ${grid.canPlaceUnit(cell, "player") ? "можно ставить" : "нельзя ставить"}`,
    ].join("\n");
  };

  let selected: GridPos | null = null;

  window.addEventListener("pointermove", (e) => {
    const hit = view.pick(e.clientX, e.clientY);
    view.setHovered(hit?.cell ?? selected);
    if (!selected) info.textContent = hit ? describe(hit.cell) : "Наведи или нажми на клетку";
  });

  window.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest(".hud")) return;
    const hit = view.pick(e.clientX, e.clientY);
    selected = hit?.cell ?? null;
    view.setHovered(selected);
    info.textContent = selected ? `${describe(selected)}\n(выбрана)` : "Наведи или нажми на клетку";
  });

  $<HTMLInputElement>("show-placement").addEventListener("change", (e) => {
    view.setShowPlacement((e.target as HTMLInputElement).checked);
  });

  const loop = () => {
    view.render();
    requestAnimationFrame(loop);
  };
  loop();
  status.textContent = "сцена работает";
} catch (err) {
  status.textContent = "ошибка запуска";
  info.textContent = String(err);
  console.error(err);
}
