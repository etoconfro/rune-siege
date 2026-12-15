import { Simulation } from "./sim/units";
import { TICK_RATE, type GameCommand } from "./sim/core";
import { ArenaView } from "./render/arenaView";
import { ArenaGrid, cellCenter } from "./shared/grid";
import { Bot, botState } from "./ai/bot";
import { mountHand } from "./hand";

declare const __APP_VERSION__: string;

const time = document.getElementById("time")!;
const info = document.getElementById("cell-info")!;
document.getElementById("version")!.textContent = `v${__APP_VERSION__}`;

try {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  document.getElementById("seed")!.textContent = `Seed ${seed}`;
  const sim = new Simulation(new ArenaGrid(), seed);
  const bot = new Bot("enemy", seed);
  const match = sim.match;
  const dialog = document.querySelector("dialog")!;
  dialog.oncancel = (event) => event.preventDefault();
  document.getElementById("again")!.onclick = () => location.reload();
  const updateScore = () => {
    const seconds = match.secondsLeft;
    time.textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    document.getElementById("phase")!.textContent = match.overtime
      ? "Овертайм · ×2 мана"
      : match.doubleMana
        ? "×2 мана"
        : "";
    for (const side of ["player", "enemy"] as const)
      document.getElementById(side)!.textContent = String(match.crowns[side]);
    if (match.result) {
      document.getElementById("result")!.textContent = {
        player: "Победа",
        enemy: "Поражение",
        draw: "Ничья",
      }[match.result];
      document.getElementById("final-score")!.textContent =
        `Вы ♛ ${match.crowns.player} — ${match.crowns.enemy} ♛ Бот`;
      dialog.showModal();
    }
  };
  updateScore();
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
      if (!match.result && hit)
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
  const step = 1000 / TICK_RATE;
  let last = performance.now();
  let elapsed = 0;
  const loop = (now: number) => {
    elapsed += Math.min(now - last, 250);
    last = now;
    if (elapsed >= step) {
      while (elapsed >= step && !match.result) {
        pending.push(...bot.decide(botState(sim, bot.side)));
        sim.tick(pending);
        pending.length = 0;
        elapsed -= step;
      }
      updateHand();
      updateScore();
    }
    view.render(sim.units, sim.towers, match.result ? 1 : elapsed / step);
    if (!match.result) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} catch (err) {
  time.textContent = "Ошибка запуска";
  info.textContent = String(err);
  console.error(err);
}
