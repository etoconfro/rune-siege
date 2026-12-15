import { Simulation } from "./sim/units";
import { TICK_RATE, type GameCommand } from "./sim/core";
import { ArenaView } from "./render/arenaView";
import { ArenaGrid, cellCenter, type GridPos } from "./shared/grid";

declare const __APP_VERSION__: string;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const status = $<HTMLSpanElement>("status");
const info = $<HTMLDivElement>("cell-info");
$<HTMLSpanElement>("version").textContent = `v${__APP_VERSION__}`;

try {
  const sim = new Simulation(new ArenaGrid());
  const grid = sim.grid;
  const pending: GameCommand[] = [];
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
    if (e.button !== 0 || (e.target as HTMLElement).closest(".hud")) return;
    const hit = view.pick(e.clientX, e.clientY);
    selected = hit?.cell ?? null;
    view.setHovered(selected);
    if (selected && grid.canPlaceUnit(selected, "player")) {
      pending.push({
        type: "play_card",
        tick: sim.tickNumber,
        side: "player",
        handIndex: 0,
        pos: cellCenter(selected, grid.cfg),
      });
    }
    info.textContent = selected ? `${describe(selected)}\n(выбрана)` : "Наведи или нажми на клетку";
  });

  $<HTMLInputElement>("show-placement").addEventListener("change", (e) => {
    view.setShowPlacement((e.target as HTMLInputElement).checked);
  });

  const step = 1000 / TICK_RATE;
  let last = performance.now();
  let elapsed = 0;
  const loop = (now: number) => {
    elapsed += Math.min(now - last, 250);
    last = now;
    while (elapsed >= step) {
      sim.tick(pending);
      pending.length = 0;
      elapsed -= step;
    }
    view.render(sim.units, elapsed / step);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  status.textContent = "Нажми на свою зону, чтобы поставить юнита";
} catch (err) {
  status.textContent = "ошибка запуска";
  info.textContent = String(err);
  console.error(err);
}
