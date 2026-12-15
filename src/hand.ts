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

function paint(el: HTMLElement, card: Card) {
  if (el.dataset.id === card.id) return;
  el.dataset.id = card.id;
  const picture = art.has(card.id);
  el.classList.toggle("art", picture);
  el.style.backgroundImage = picture
    ? `linear-gradient(transparent 50%, rgb(8 10 20 / 0.85)), url("${import.meta.env.BASE_URL}cards/${card.id}.webp")`
    : "";
  el.innerHTML = picture
    ? `<b></b><i></i><span></span>`
    : `<b></b><svg aria-hidden="true" viewBox="0 0 32 32"><path d="${paths[card.id]}"/></svg><span></span>`;
  el.querySelector("b")!.textContent = String(card.cost);
  el.querySelector("span")!.textContent = card.name;
}

export function mountHand(
  player: PlayerCards,
  highlight: (card: Card | null) => void,
  drop: (index: number, x: number, y: number) => void,
) {
  const hand = document.getElementById("hand")!;
  const next = document.getElementById("next")!;
  const meter = document.querySelector("meter")!;
  const amount = document.getElementById("amount")!;
  meter.max = maxMana;
  let active: number | undefined;
  const buttons = player.hand.map((_, index) => {
    const button = document.createElement("button");
    button.className = "card";
    hand.append(button);
    button.onpointerdown = (e) => {
      if (active !== undefined || e.button !== 0 || button.disabled) return;
      active = e.pointerId;
      button.setPointerCapture(active);
      const ghost = button.cloneNode(true) as HTMLElement;
      ghost.classList.add("ghost");
      document.body.append(ghost);
      button.classList.add("held");
      highlight(player.hand[index]!);
      const move = (event: PointerEvent) => {
        if (event.pointerId !== active) return;
        ghost.style.left = event.clientX + "px";
        ghost.style.top = event.clientY + "px";
      };
      move(e);
      button.onpointermove = move;
      button.onpointerup = (event) => {
        if (event.pointerId === active) drop(index, event.clientX, event.clientY);
      };
      button.onlostpointercapture = (event) => {
        if (event.pointerId !== active) return;
        ghost.remove();
        button.classList.remove("held");
        highlight(null);
        active = undefined;
        button.onpointermove = button.onpointerup = button.onlostpointercapture = null;
      };
    };
    return button;
  });
  return () => {
    if (meter.value !== player.mana || !amount.textContent) {
      meter.value = player.mana;
      amount.textContent = `Мана ${player.mana} / ${maxMana}`;
    }
    buttons.forEach((button, i) => {
      const card = player.hand[i]!;
      paint(button, card);
      button.disabled = card.cost > player.mana;
    });
    paint(next, player.deck[0]!);
  };
}
