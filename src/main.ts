import { Simulation } from "./sim/units";
import { TICK_RATE, type GameCommand } from "./sim/core";
import { ArenaView } from "./render/arenaView";
import { ArenaGrid, cellCenter } from "./shared/grid";
import { mountHand } from "./hand";

declare const __APP_VERSION__: string;

const status = document.getElementById("status")!;
const info = document.getElementById("cell-info")!;
document.getElementById("version")!.textContent = `v${__APP_VERSION__}`;

try {
  // Фиксированный seed демонстрирует все четыре роли сразу.
  const sim = new Simulation(new ArenaGrid(), 4);
  const grid = sim.grid;
  const pending: GameCommand[] = [];
  const canvas = document.querySelector("canvas")!;
  const view = new ArenaView(canvas, grid);
  const toggle = document.querySelector("input")!;
  toggle.onchange = () => view.setShowPlacement(toggle.checked);
  const updateHand = mountHand(
    sim.players.player,
    (on) => view.setShowPlacement(on || toggle.checked),
    (handIndex, x, y) => {
      const hit = view.pick(x, y);
      if (hit)
        pending.push({
          type: "play_card",
          tick: sim.tickNumber,
          side: "player",
          handIndex,
          pos: cellCenter(hit.cell, grid.cfg),
        });
    },
  );
  updateHand();

  window.addEventListener("pointermove", (e) => {
    const cell = view.pick(e.clientX, e.clientY)?.cell;
    view.setHovered(cell ?? null);
    info.textContent = cell
      ? `Клетка ${cell.col}, ${cell.row} · ${grid.terrainAt(cell)} · ${grid.canPlaceUnit(cell, "player") ? "можно ставить" : "нельзя ставить"}`
      : "Перетащите карту на поле";
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 2) return;
    const hit = view.pick(e.clientX, e.clientY);
    if (hit) sim.spawnDebugGuard(cellCenter(hit.cell, grid.cfg));
  });

  const step = 1000 / TICK_RATE;
  let last = performance.now();
  let elapsed = 0;
  const loop = (now: number) => {
    elapsed += Math.min(now - last, 250);
    last = now;
    if (elapsed >= step) {
      while (elapsed >= step) {
        sim.tick(pending);
        pending.length = 0;
        elapsed -= step;
      }
      updateHand();
    }
    view.render(sim.units, sim.towers, elapsed / step);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  status.textContent = "ПКМ на стороне врага — вызвать стража";
} catch (err) {
  status.textContent = "Ошибка запуска";
  info.textContent = String(err);
  console.error(err);
}
