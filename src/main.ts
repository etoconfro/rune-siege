import { Models } from "./render/models";
import type { Card } from "./sim/cards";
import { Simulation } from "./sim/units";
import { TICK_RATE, type GameCommand } from "./sim/core";
import { ArenaView } from "./render/arenaView";
import { ArenaGrid, worldToSim } from "./shared/grid";
import { Bot, botState } from "./ai/bot";
import { mountHand } from "./hand";

declare const __APP_VERSION__: string;

const time = document.getElementById("time")!;
const info = document.getElementById("cell-info")!;
document.getElementById("version")!.textContent = `v${__APP_VERSION__}`;

try {
  time.textContent = "Загрузка…";
  info.textContent = "Загрузка…";
  const models = new Models();
  await models.load();
  info.textContent = "Перетащите карту на поле";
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
  const view = new ArenaView(canvas, grid, models);
  const toggle = document.querySelector("input")!;
  toggle.onchange = () => view.setShowPlacement(toggle.checked);
  let dragging: Card | null = null;
  const updateHand = mountHand(
    sim.players.player,
    (card) => {
      dragging = card;
      if (!card) info.textContent = "Перетащите карту на поле";
      view.setShowPlacement(!!card || toggle.checked, card);
    },
    (handIndex, x, y) => {
      const hit = view.pick(x, y);
      if (!match.result && hit)
        pending.push({
          type: "play_card",
          tick: sim.tickNumber,
          side: "player",
          handIndex,
          pos: worldToSim(hit.world),
        });
    },
  );
  updateHand();

  window.addEventListener("pointermove", (e) => {
    const hit = view.pick(e.clientX, e.clientY);
    const cell = hit?.cell;
    const valid =
      hit &&
      (dragging
        ? grid.canPlay(dragging, worldToSim(hit.world), "player")
        : grid.canPlaceUnit(hit.cell, "player"));
    view.setHovered(hit);
    info.textContent = cell
      ? `Клетка ${cell.col}, ${cell.row} · ${grid.terrainAt(cell)} · ${valid ? "можно ставить" : "нельзя ставить"}`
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
        view.beforeTick(sim.units, sim.towers, sim.buildings, sim.tickNumber);
        sim.tick(pending);
        pending.length = 0;
        elapsed -= step;
      }
      updateHand();
      updateScore();
    }
    view.render(
      sim.units,
      sim.towers,
      sim.buildings,
      sim.spells,
      match.result ? 1 : elapsed / step,
    );
    if (!match.result) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
} catch (err) {
  time.textContent = "Ошибка запуска";
  info.textContent = String(err);
  console.error(err);
}
