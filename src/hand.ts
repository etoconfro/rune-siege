import { TICK_RATE } from "./sim/core";
import { maxMana, type Card, type PlayerCards } from "./sim/cards";

// Эмблемы карт на технической арене.
const paths: Record<string, string> = {
  griffin:
    "M16 28 12 18 6 16 2 5 12 10 16 15 20 10 30 5 26 16 20 18Z M13 11 14 5 19 4 22 7 18 8 18 12",
  "rune-obelisk": "M6 28h20v-4H6Z M10 24V9l6-6 6 6v15 M16 10l3 5-3 5-3-5Z",
  "fire-rune": "M16 2Q18 10 11 13L9 8C-5 30 28 38 27 18L23 10 21 16Z M16 28q-7-3 0-11 7 8 0 11Z",
  "rune-guard": "M16 2 28 7v9q0 8-12 14Q4 24 4 16V7Z M16 8v15m-6-10 6-5 6 5m-12 4 6 5 6-5",
  crossbowman: "M4 20Q16-5 28 20L16 25Z M16 29V3m-4 5 4-5 4 5",
  "stone-golem":
    "M10 4h12l2 10-8 5-8-5Z M12 11h2m4 0h2 M6 15l7 6-2 7H2l1-10Z M26 15l-7 6 2 7h9l-1-10Z",
  "rat-pack":
    "M9 15C-3 12 5 1 12 10h8C27 1 35 12 23 15l-7 12Z M13 16h.1m5.9 0h.1M11 21l-8-2m8 5-7 2m17-5 8-2m-8 5 7 2",
};

// Обложки карт (public/cards/<id>.webp). Карты без обложки показывают эмблему.
const art = new Set([
  "rune-guard",
  "crossbowman",
  "stone-golem",
  "rat-pack",
  "griffin",
  "rune-obelisk",
  "fire-rune",
]);

/** Адрес обложки карты или undefined, если её нет. */
export function cardArt(id: string) {
  return art.has(id) ? `${import.meta.env.BASE_URL}cards/${id}.webp` : undefined;
}

/** Характеристики карты для подсказки, пока карта выбрана: здоровье, урон, дальность. */
export function cardStats(card: Card): { icon: string; label: string; value: string }[] {
  const seconds = (ticks: number) => (ticks / TICK_RATE).toLocaleString("ru-RU") + " с";
  if (card.type === "spell") {
    const s = card.spell;
    return [
      { icon: "🔥", label: "по бойцам", value: String(s.damage) },
      { icon: "🏰", label: "по башням", value: String(Math.round(s.damage * s.towerMultiplier)) },
      { icon: "◎", label: "радиус", value: s.radius.toLocaleString("ru-RU") },
    ];
  }
  if (card.type === "building") {
    const b = card.building;
    return [
      { icon: "♥", label: "здоровье", value: String(b.hp) },
      { icon: "⚔", label: "урон", value: String(b.damage) },
      { icon: "⏳", label: "стоит", value: b.lifetimeSeconds + " с" },
    ];
  }
  const u = card.unit;
  const many = card.count > 1 ? ` ×${card.count}` : "";
  return [
    { icon: "♥", label: "здоровье", value: u.hp + many },
    {
      icon: "⚔",
      label: card.target === "buildings" ? "урон по зданиям" : "урон",
      value: u.damage + many,
    },
    { icon: "⏱", label: "удар раз в", value: seconds(u.cooldownTicks) },
    {
      icon: "➶",
      label: "дальность",
      value: u.attackRadius <= 1.5 ? "ближний бой" : u.attackRadius.toLocaleString("ru-RU"),
    },
  ];
}

function paint(el: HTMLElement, card: Card) {
  if (el.dataset.id === card.id) return;
  el.dataset.id = card.id;
  const picture = art.has(card.id);
  el.classList.toggle("art", picture);
  el.dataset.type = card.type;
  el.innerHTML = picture
    ? `<i class="pic"></i><b></b><span></span>`
    : `<i class="pic"><svg aria-hidden="true" viewBox="0 0 32 32"><path d="${paths[card.id]}"/></svg></i><b></b><span></span>`;
  if (picture)
    el.querySelector<HTMLElement>(".pic")!.style.backgroundImage =
      `url("${import.meta.env.BASE_URL}cards/${card.id}.webp")`;
  el.querySelector("b")!.textContent = String(card.cost);
  el.querySelector("span")!.textContent = card.name;
  // Короткая анимация появления новой карты в руке.
  el.classList.remove("dealt");
  void el.offsetWidth;
  el.classList.add("dealt");
}

export function mountHand(
  player: PlayerCards,
  highlight: (card: Card | null) => void,
  /** Возвращает true, если карта сыграна. */
  drop: (index: number, x: number, y: number) => boolean,
) {
  const hand = document.getElementById("hand")!;
  const next = document.getElementById("next")!;
  const bar = document.getElementById("mana")!;
  const fill = bar.querySelector<HTMLElement>(".fill")!;
  const amount = document.getElementById("amount")!;
  bar.setAttribute("aria-valuemax", String(maxMana));
  bar.style.setProperty("--segments", String(maxMana));
  let shownMana = -1;
  let active: number | undefined;
  /** Карта, выбранная касанием: она приподнята, и следующее касание поля ставит её. */
  let selected: number | undefined;
  const select = (index: number | undefined) => {
    selected = index;
    buttons.forEach((b, i) => b.classList.toggle("selected", i === index));
    highlight(index === undefined ? null : player.hand[index]!);
  };
  // Карта «ныряет» в поле в точке броска.
  const dive = (source: HTMLElement, x: number, y: number) => {
    const el = source.cloneNode(true) as HTMLElement;
    el.className = "card dive";
    el.style.left = x + "px";
    el.style.top = y + "px";
    document.body.append(el);
    el.addEventListener("animationend", () => el.remove());
    setTimeout(() => el.remove(), 600);
  };
  const buttons = player.hand.map((_, index) => {
    const button = document.createElement("button");
    button.className = "card";
    hand.append(button);
    button.onpointerdown = (e) => {
      if (active !== undefined || e.button !== 0 || button.disabled) return;
      active = e.pointerId;
      button.setPointerCapture(active);
      const startX = e.clientX,
        startY = e.clientY;
      let dragged = false;
      const ghost = button.cloneNode(true) as HTMLElement;
      ghost.className = "card ghost";
      ghost.style.display = "none";
      document.body.append(ghost);
      // Реакция сразу: карта вдавливается под пальцем, поле показывает, куда можно ставить.
      button.classList.add("pressed");
      highlight(player.hand[index]!);
      const move = (event: PointerEvent) => {
        if (event.pointerId !== active) return;
        if (!dragged && Math.hypot(event.clientX - startX, event.clientY - startY) > 8) {
          dragged = true;
          ghost.style.display = "";
          button.classList.add("held");
        }
        ghost.style.left = event.clientX + "px";
        ghost.style.top = event.clientY + "px";
      };
      button.onpointermove = move;
      let tapped = false;
      button.onpointerup = (event) => {
        if (event.pointerId !== active) return;
        if (!dragged) {
          // Касание без перетаскивания: выбрать карту или снять выбор.
          tapped = true;
          return;
        }
        if (!drop(index, event.clientX, event.clientY)) return;
        selected = undefined;
        dive(ghost, event.clientX, event.clientY);
      };
      button.onlostpointercapture = (event) => {
        if (event.pointerId !== active) return;
        ghost.remove();
        button.classList.remove("held", "pressed");
        active = undefined;
        button.onpointermove = button.onpointerup = button.onlostpointercapture = null;
        if (tapped) select(selected === index ? undefined : index);
        else select(selected === index ? undefined : selected);
      };
    };
    return button;
  });
  // Выбранная касанием карта ставится касанием поля.
  window.addEventListener("pointerup", (e) => {
    if (selected === undefined || active !== undefined) return;
    if (!(e.target instanceof HTMLCanvasElement)) return;
    const button = buttons[selected]!;
    if (button.disabled || !drop(selected, e.clientX, e.clientY)) return;
    const ghost = button.cloneNode(true) as HTMLElement;
    select(undefined);
    dive(ghost, e.clientX, e.clientY);
  });
  return () => {
    // Полоска заполняется плавно: целые деления плюс доля следующего.
    const level = (player.mana + player.manaProgress) / maxMana;
    fill.style.transform = `scaleX(${level})`;
    if (shownMana !== player.mana) {
      if (player.mana > shownMana && shownMana >= 0) {
        amount.classList.remove("pulse");
        void amount.offsetWidth;
        amount.classList.add("pulse");
      }
      shownMana = player.mana;
      amount.textContent = String(player.mana);
      bar.setAttribute("aria-valuenow", String(player.mana));
      bar.classList.toggle("full", player.mana >= maxMana);
    }
    buttons.forEach((button, i) => {
      const card = player.hand[i]!;
      paint(button, card);
      const locked = card.cost > player.mana;
      if (button.disabled && !locked) {
        button.classList.remove("ready");
        void button.offsetWidth;
        button.classList.add("ready");
      }
      button.disabled = locked;
      if (locked && selected === i) select(undefined);
      const need = locked
        ? Math.min(1, (card.cost - player.mana - player.manaProgress) / card.cost)
        : 0;
      button.style.setProperty("--need", need.toFixed(3));
    });
    paint(next, player.deck[0]!);
  };
}
