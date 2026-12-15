import data from "../data/cards.json";
import rules from "../data/deck.json";
import { secondsToTicks, type SeededRandom } from "./core";

export interface Card {
  readonly id: string;
  readonly name: string;
  readonly cost: number;
  readonly type: "unit";
  readonly target: "any" | "buildings";
  readonly count: number;
  readonly unit: Readonly<(typeof data)[number]["unit"]>;
}

export const cards = data.map((card): Card => {
  if (card.type !== "unit" || (card.target !== "any" && card.target !== "buildings"))
    throw new Error(`Некорректная карта: ${card.id}`);
  return { ...card, type: card.type, target: card.target };
});

const interval = secondsToTicks(rules.manaIntervalSeconds);
export const maxMana = rules.maxMana;

export class PlayerCards {
  mana = rules.startingMana;
  readonly hand: Card[];
  readonly deck: Card[];

  constructor(random: SeededRandom) {
    this.deck = Array.from({ length: rules.copies }, () => cards).flat();
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = random.int(i + 1);
      [this.deck[i], this.deck[j]] = [this.deck[j]!, this.deck[i]!];
    }
    this.hand = this.deck.splice(0, rules.handSize);
  }

  #progress = 0;
  regenerate(doubleMana: boolean): void {
    this.#progress += doubleMana ? 2 : 1;
    if (this.#progress >= interval) {
      this.#progress -= interval;
      if (this.mana < maxMana) this.mana++;
    }
  }

  play(index: number): Card | undefined {
    const card = this.hand[index];
    if (!Number.isInteger(index) || !card || this.mana < card.cost) return;
    this.mana -= card.cost;
    this.hand[index] = this.deck.shift()!;
    this.deck.push(card);
    return card;
  }
}
