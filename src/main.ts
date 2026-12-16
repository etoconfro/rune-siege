import type * as THREE from "three";
import { Models } from "./render/models";
import { GameAudio, type SoundName } from "./audio";
import { cards, type Card } from "./sim/cards";
import { Simulation } from "./sim/units";
import { TICK_RATE, type GameCommand } from "./sim/core";
import { ArenaView } from "./render/arenaView";
import { ArenaGrid, worldToSim } from "./shared/grid";
import { Bot, botState } from "./ai/bot";
import { cardArt, mountHand } from "./hand";
import { connectOnline } from "./net/lobby";
import { Lockstep } from "./net/lockstep";
import type { Side } from "./shared/grid";

declare const __APP_VERSION__: string;
declare const __BUILD_ID__: string;

/**
 * GitHub Pages разрешает браузеру 10 минут показывать старую страницу, не спрашивая сайт.
 * Поэтому при запуске сверяем метку сборки с build.json на сайте и, если вышла новая,
 * один раз перезагружаемся (перезагрузка заново спрашивает страницу у сайта).
 */
function checkFreshBuild() {
  if (import.meta.env.DEV) return;
  fetch(`${import.meta.env.BASE_URL}build.json`, { cache: "no-store" })
    .then((res) => res.json() as Promise<{ id?: string }>)
    .then(({ id }) => {
      if (!id || id === __BUILD_ID__ || sessionStorage.getItem("reloaded-for") === id) return;
      sessionStorage.setItem("reloaded-for", id);
      location.reload();
    })
    .catch(() => {});
}
checkFreshBuild();

const time = document.getElementById("time")!;
const info = document.getElementById("cell-info")!;
document.getElementById("version")!.textContent = `v${__APP_VERSION__}`;

const SPEAKER =
  '<path d="M4 9h4l5-4v14l-5-4H4Z"/><path class="wave" d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"/>';
const NOTE =
  '<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>';

try {
  time.textContent = "Загрузка…";
  info.textContent = "Загрузка…";
  const models = new Models();
  await models.load();
  const loading = document.getElementById("loading")!;
  loading.classList.add("done");
  setTimeout(() => loading.remove(), 600);
  // Картинки итога загружаем заранее, чтобы в конце матча они появились сразу.
  for (const name of ["victory", "defeat"])
    new Image().src = `${import.meta.env.BASE_URL}ui/${name}.webp`;
  // Игра с другом: ?host создаёт комнату, ?room=<код> входит в неё. Иначе бой с ботом.
  const online = await connectOnline(new URLSearchParams(location.search));
  const local: Side = online?.local ?? "player";
  const foe: Side = local === "player" ? "enemy" : "player";
  /** Элемент счёта: слева всегда «Вы», справа соперник. */
  const scoreId = (side: Side) => (side === local ? "player" : "enemy");
  if (online) {
    document.body.classList.add("online");
    for (const who of document.querySelectorAll(".team.red .who")) who.textContent = "Друг";
    // Друг играет красными: его счёт слева тоже красный.
    if (local === "enemy")
      for (const team of document.querySelectorAll(".team"))
        team.classList.replace(
          team.classList.contains("blue") ? "blue" : "red",
          team.classList.contains("blue") ? "red" : "blue",
        );
  }
  const friendButton = document.getElementById("friend");
  if (friendButton) friendButton.onclick = () => (location.href = `${location.pathname}?host`);
  info.textContent = "Перетащите карту на поле или коснитесь карты, затем поля";
  const seed = online?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0]!;
  document.getElementById("seed")!.textContent = `Seed ${seed}`;
  const sim = new Simulation(new ArenaGrid(), seed);
  const bot = new Bot("enemy", seed);
  // Только при разработке: доступ к бою из консоли браузера для проверки эффектов.
  if (import.meta.env.DEV) Object.assign(window, { __sim: sim });
  const match = sim.match;
  const dialog = document.querySelector("dialog")!;
  dialog.oncancel = (event) => event.preventDefault();
  document.getElementById("again")!.onclick = () =>
    online ? (location.href = location.pathname) : location.reload();
  const audio = new GameAudio(typeof localStorage === "undefined" ? null : localStorage);
  const toggles = [
    ["sfx-toggle", () => audio.settings.sfx, (on: boolean) => audio.setSfx(on), SPEAKER],
    ["music-toggle", () => audio.settings.music, (on: boolean) => audio.setMusic(on), NOTE],
  ] as const;
  for (const [id, get, set, icon] of toggles) {
    const button = document.getElementById(id)!;
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}<path class="slash" d="M4 4 20 20"/></svg>`;
    const show = () => {
      button.setAttribute("aria-pressed", String(get()));
      button.classList.toggle("off", !get());
    };
    button.onclick = () => {
      audio.unlock();
      set(!get());
      show();
    };
    show();
  }
  // Браузер разрешает звук только после действия игрока.
  window.addEventListener("pointerdown", () => audio.unlock(), { capture: true });
  // Старые айфоны разрешают звук только по окончании касания или по клику.
  window.addEventListener("touchend", () => audio.unlock(), { capture: true });
  window.addEventListener("click", () => audio.unlock(), { capture: true });
  window.addEventListener("keydown", () => audio.unlock(), { capture: true });
  document.addEventListener("visibilitychange", () => audio.setHidden(document.hidden));
  let crowns = { player: 0, enemy: 0 };
  let overtime = false;
  let doubled = false;
  let finished = false;
  const phaseEl = document.getElementById("phase")!;
  const updateScore = () => {
    const seconds = match.secondsLeft;
    // Пишем в страницу только изменения: лишняя запись 20 раз в секунду заставляет
    // браузер пересчитывать вёрстку и отнимает время у кадра.
    const clock = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    if (time.textContent !== clock) time.textContent = clock;
    const phase = match.overtime ? "Овертайм · ×2 мана" : match.doubleMana ? "×2 мана" : "";
    if (phaseEl.textContent !== phase) phaseEl.textContent = phase;
    for (const side of ["player", "enemy"] as const) {
      const el = document.getElementById(scoreId(side))!;
      const text = String(match.crowns[side]);
      // Значок подпрыгивает, когда до него долетит корона (flyCrown).
      if (el.textContent !== text) el.textContent = text;
    }
    document.body.classList.toggle("overtime", match.overtime);
    document.body.classList.toggle("hurry", !match.result && seconds <= 10);
    if (match.doubleMana && !doubled && !match.overtime) announce("×2 мана!", "mana");
    doubled ||= match.doubleMana;
    if (match.crowns.player + match.crowns.enemy > crowns.player + crowns.enemy)
      audio.play("crown");
    crowns = { ...match.crowns };
    if (match.overtime && !overtime) {
      overtime = true;
      audio.setTense(true);
      audio.play("overtime");
      announce("Овертайм!", "overtime");
    }
    if (match.result && !finished) {
      finished = true;
      audio.stopMusic();
      audio.play(match.result === foe ? "defeat" : "victory");
      dialog.querySelector(".confetti")?.remove();
      if (match.result === local) dialog.append(confetti());
    }
    if (match.result) {
      // Итог с точки зрения этого игрока: "player" — победа, "enemy" — поражение.
      const mine = match.result === "draw" ? "draw" : match.result === local ? "player" : "enemy";
      document.getElementById("result")!.textContent = {
        player: "Победа",
        enemy: "Поражение",
        draw: "Ничья",
      }[mine];
      dialog.dataset.result = mine;
      const art = document.getElementById("result-art") as HTMLImageElement;
      art.src = `${import.meta.env.BASE_URL}ui/${mine === "enemy" ? "defeat" : "victory"}.webp`;
      document.getElementById("final-score")!.textContent =
        `Вы ${match.crowns[local]} : ${match.crowns[foe]} ${online ? "Друг" : "Бот"}`;
      dialog.showModal();
    }
  };
  updateScore();
  const grid = sim.grid;
  const pending: GameCommand[] = [];
  const canvas = document.querySelector("canvas")!;
  const view = new ArenaView(canvas, grid, models, local);
  if (import.meta.env.DEV) Object.assign(window, { __view: view });
  const attackSounds: Record<string, SoundName> = {
    "rune-guard": "sword",
    "rat-pack": "bite",
    "stone-golem": "golem",
    griffin: "griffin",
    crossbowman: "crossbow",
    "rune-obelisk": "orb",
    "fire-mage": "orb",
  };
  // Сыгранная противником карта выезжает вверху экрана, под шапкой, и не закрывает бой.
  const enemyPlays = document.getElementById("enemy-plays")!;
  const showEnemyCard = (id: string) => {
    const card = cards.find((c) => c.id === id);
    if (!card) return;
    const pop = document.createElement("div");
    pop.className = `play-pop ${card.type}`;
    const pic = document.createElement("i");
    const url = cardArt(id);
    if (url) pic.style.backgroundImage = `url("${url}")`;
    const cost = document.createElement("b");
    cost.textContent = String(card.cost);
    const name = document.createElement("span");
    name.textContent = card.name;
    pop.append(pic, cost, name);
    enemyPlays.prepend(pop);
    while (enemyPlays.children.length > 3) enemyPlays.lastElementChild!.remove();
    // Запасной таймер: при «уменьшить движение» анимации нет и события конца тоже.
    setTimeout(() => pop.remove(), 2200);
  };
  // Большая надпись посреди экрана: «×2 мана!», «Овертайм!».
  /** Золотое и цветное конфетти над свитком победы. */
  const confetti = () => {
    const box = document.createElement("div");
    box.className = "confetti";
    const colors = ["#ffd45c", "#4fb2ff", "#ff6b5a", "#7be07b", "#fff3c4", "#c08cff"];
    for (let i = 0; i < 70; i++) {
      const piece = document.createElement("i");
      piece.style.left = Math.random() * 100 + "%";
      piece.style.background = colors[i % colors.length]!;
      piece.style.setProperty("--drift", (Math.random() - 0.5) * 30 + "vw");
      piece.style.setProperty("--spin", (Math.random() - 0.5) * 1440 + "deg");
      piece.style.animationDuration = 1.8 + Math.random() * 1.8 + "s";
      piece.style.animationDelay = Math.random() * 0.6 + "s";
      if (i % 3 === 0) piece.style.borderRadius = "50%";
      box.append(piece);
    }
    return box;
  };
  const announce = (text: string, kind = "") => {
    const el = document.createElement("div");
    el.className = `announce ${kind}`;
    el.textContent = text;
    document.body.append(el);
    setTimeout(() => el.remove(), 2000);
  };
  // Корона вылетает из павшей башни и летит к счёту победившей стороны.
  const flyCrown = (from: THREE.Vector3, winner: "player" | "enemy") => {
    const start = view.toScreen(from.clone().setY(3));
    const badge = document.getElementById(scoreId(winner))!.parentElement!.getBoundingClientRect();
    const crown = document.createElement("div");
    crown.className = "flying-crown";
    crown.innerHTML = '<svg><use href="#crown" /></svg>';
    document.body.append(crown);
    const dx = badge.left + badge.width / 2 - start.x,
      dy = badge.top + badge.height / 2 - start.y;
    crown.style.left = start.x + "px";
    crown.style.top = start.y + "px";
    const flight = crown.animate(
      [
        { transform: "translate(-50%, -50%) scale(0.2) rotate(-30deg)", opacity: 0 },
        { transform: "translate(-50%, -80%) scale(1.6) rotate(8deg)", opacity: 1, offset: 0.3 },
        { transform: "translate(-50%, -80%) scale(1.4) rotate(0deg)", opacity: 1, offset: 0.5 },
        {
          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.5)`,
          opacity: 0.9,
        },
      ],
      { duration: 1300, easing: "cubic-bezier(0.5, 0, 0.3, 1)" },
    );
    const land = () => {
      crown.remove();
      const score = document.getElementById(scoreId(winner))!;
      score.classList.remove("bump");
      void score.offsetWidth;
      score.classList.add("bump");
    };
    flight.onfinish = land;
    setTimeout(land, 1600);
  };
  const spawnSounds: Record<string, SoundName> = {
    "rune-guard": "spawn-guard",
    crossbowman: "spawn-crossbow",
    "stone-golem": "spawn-golem",
    "rat-pack": "spawn-rats",
    griffin: "spawn-griffin",
    "rune-obelisk": "spawn-obelisk",
    "fire-mage": "spawn-obelisk",
  };
  view.onEvent = (event) => {
    switch (event.type) {
      case "spawn":
        if (event.side !== local) showEnemyCard(event.id);
        audio.play("spawn");
        return spawnSounds[event.id] && audio.play(spawnSounds[event.id]!);
      case "attack": {
        const sound = attackSounds[event.id];
        return sound && audio.play(sound);
      }
      case "impact":
        // Стрелы башен стреляют постоянно — их не озвучиваем.
        return event.id === "tower" || event.id === "king" ? undefined : audio.play("impact");
      case "death":
        return audio.play("death");
      case "tower-destroyed":
        flyCrown(event.pos, event.side === "player" ? "enemy" : "player");
        return audio.play("tower");
      case "building-destroyed":
        return audio.play("building");
      case "fireball":
        if (event.side !== local) showEnemyCard("fire-rune");
        return audio.play("whistle", 1);
      case "explosion":
        return audio.play("explosion");
    }
  };
  const toggle = document.querySelector("input")!;
  toggle.onchange = () => view.setShowPlacement(toggle.checked);
  let dragging: Card | null = null;
  // Онлайн: ход уходит другу и выполняется у обоих через INPUT_DELAY тиков.
  // Пока ход в пути, ту же карту второй раз сыграть нельзя.
  const inFlight = new Map<number, number>();
  const net =
    online && new Lockstep(local, (frame) => online.channel.send({ f: frame }), online.delay);
  if (import.meta.env.DEV && net) Object.assign(window, { __net: net });
  const updateHand = mountHand(
    sim.players[local],
    (card) => {
      if (card && !dragging) audio.play("pick");
      dragging = card;
      if (card) info.textContent = `${card.name} — коснитесь поля или перетащите карту`;
      if (!card) {
        info.textContent = "Перетащите карту на поле или коснитесь карты, затем поля";
        document.body.classList.remove("over-arena");
        // Карту отпустили: подсветка клетки и призрак не должны ждать движения мыши.
        view.setHovered(null);
        view.setGhost(null);
      }
      view.setShowPlacement(!!card || toggle.checked, card);
    },
    (handIndex, x, y) => {
      const raw = view.pick(x, y, true);
      const hit = raw && view.snap(raw);
      if (match.result || !hit || inFlight.has(handIndex)) return false;
      audio.play("place");
      const pos = worldToSim(hit.world);
      if (net) {
        net.play({ type: "play_card", handIndex, pos });
        inFlight.set(handIndex, sim.tickNumber);
        return true;
      }
      pending.push({ type: "play_card", tick: sim.tickNumber, side: "player", handIndex, pos });
      return true;
    },
  );
  updateHand();

  window.addEventListener("pointermove", (e) => {
    const raw = view.pick(e.clientX, e.clientY, !!dragging);
    // Карту нельзя «увести» туда, где ставить нельзя: призрак остаётся на краю зоны.
    const hit = raw && dragging ? view.snap(raw) : raw;
    view.setGhost(dragging ? hit : null);
    document.body.classList.toggle("over-arena", !!dragging && !!hit);
    const cell = hit?.cell;
    const valid =
      hit &&
      (dragging
        ? grid.canPlay(dragging, worldToSim(hit.world), local)
        : grid.canPlaceUnit(hit.cell, local));
    // Клетки видны только пока игрок держит карту.
    view.setHovered(dragging ? hit : null);
    info.textContent = !dragging
      ? "Перетащите карту на поле или коснитесь карты, затем поля"
      : !cell
        ? "Ведите на поле"
        : valid
          ? "Отпустите или коснитесь — боец встанет здесь"
          : "Сюда нельзя — карта встанет в ближайшую клетку";
  });

  canvas.addEventListener("pointerup", (event) => {
    if (!dragging && !match.result && event.button === 0)
      view.inspectBuilding(event.clientX, event.clientY, sim.buildings);
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  // Проверка, что бой у обоих одинаковый: раз в 2 секунды сверяем отпечаток состояния.
  const checks = new Map<number, string>();
  const theirChecks = new Map<number, string>();
  let desync = false;
  const checksum = () =>
    [
      sim.towers.map((t) => t.hp).join(","),
      sim.units.map((u) => `${u.id}:${u.hp}:${u.pos.x.toFixed(3)}:${u.pos.y.toFixed(3)}`).join(";"),
    ].join("|");
  const compare = (tick: number) => {
    const a = checks.get(tick),
      b = theirChecks.get(tick);
    if (a === undefined || b === undefined) return;
    checks.delete(tick);
    theirChecks.delete(tick);
    if (a !== b && !desync) {
      desync = true;
      announce("Бой разошёлся у вас и у друга", "overtime");
      console.error("Рассинхрон на тике", tick);
    }
  };
  if (online && net) {
    online.channel.onmessage = (data) => {
      const message = data as { f?: Parameters<Lockstep["receive"]>[0]; h?: [number, string] };
      if (message.f) net.receive(message.f);
      if (message.h) {
        theirChecks.set(message.h[0], message.h[1]);
        compare(message.h[0]);
      }
    };
    online.channel.onclose = () => {
      if (match.result) return;
      announce("Друг отключился", "overtime");
      info.textContent = "Соединение с другом потеряно";
    };
  }
  const step = 1000 / TICK_RATE;
  let last = performance.now();
  let elapsed = 0;
  const loop = (now: number) => {
    elapsed += Math.min(now - last, 250);
    last = now;
    if (elapsed >= step) {
      while (elapsed >= step && !match.result) {
        if (net) {
          const commands = net.step(sim.tickNumber);
          // Ход друга ещё в пути: ждём, не копя отставание больше чем на 5 тиков.
          if (!commands) {
            elapsed = Math.min(elapsed, step * 5);
            break;
          }
          pending.push(...commands);
        } else pending.push(...bot.decide(botState(sim, bot.side)));
        sim.tick(pending);
        view.afterTick(sim.tickNumber, sim.combatEvents);
        pending.length = 0;
        elapsed -= step;
        for (const [index, at] of inFlight)
          if (net && sim.tickNumber > at + net.delay) inFlight.delete(index);
        if (online && sim.tickNumber % 40 === 0) {
          const hash = checksum();
          checks.set(sim.tickNumber, hash);
          online.channel.send({ h: [sim.tickNumber, hash] });
          compare(sim.tickNumber);
        }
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
  document.getElementById("loading")?.remove();
  time.textContent = "Ошибка запуска";
  info.textContent = String(err);
  console.error(err);
}
