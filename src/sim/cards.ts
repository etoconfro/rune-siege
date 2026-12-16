import data from "../data/cards.json";
import rules from "../data/deck.json";
import { secondsToTicks, type SeededRandom } from "./core";

export type Movement = "ground" | "air";
export type Attacks = Movement | "both";
type Raw = (typeof data)[number];
type Base = Readonly<Pick<Raw, "id" | "name" | "cost">>;
export type UnitCard = Base & {
  readonly type: "unit";
  readonly target: "any" | "buildings";
  readonly count: number;
  readonly unit: Readonly<NonNullable<Raw["unit"]> & { movement: Movement; attacks: Attacks }>;
};
export type BuildingCard = Base & {
  readonly type: "building";
  readonly building: Readonly<NonNullable<Raw["building"]> & { attacks: Attacks }>;
};
export type SpellCard = Base & {
  readonly type: "spell";
  readonly spell: Readonly<NonNullable<Raw["spell"]>>;
};
export type Card = UnitCard | BuildingCard | SpellCard;

export function attacks(value: string): Attacks {
  if (value === "ground" || value === "air" || value === "both") return value;
  throw new Error("Неизвестный тип атаки: " + value);
}
export const cards = data.map((c): Card => {
  const { id, name, cost, type, unit, building, spell, target, count } = c;
  if (type === "spell" && spell) return { id, name, cost, type, spell };
  if (type === "building" && building)
    return { id, name, cost, type, building: { ...building, attacks: attacks(building.attacks) } };
  if (
    type === "unit" &&
    unit &&
    count &&
    (target === "any" || target === "buildings") &&
    (unit.movement === "air" || unit.movement === "ground")
  )
    return {
      id,
      name,
      cost,
      type,
      target,
      count,
      unit: { ...unit, movement: unit.movement, attacks: attacks(unit.attacks) },
    };
  throw new Error("Некорректная карта: " + id);
});

// Колода из 8 карт, одинаковая для обеих сторон, разный порядок после тасовки.
// repeat: "none" — карт уже восемь; "seeded" — случайный повтор; id — повтор этой карты.
export function matchDeck(random: SeededRandom) {
  const ids: string[] = [...rules.cards];
  if (rules.repeat === "seeded") ids.push(ids[random.int(ids.length)]!);
  else if (rules.repeat !== "none") ids.push(rules.repeat);
  return ids.map((id) => {
    const card = cards.find((c) => c.id === id);
    if (!card) throw new Error("Нет карты " + id);
    return card;
  });
}

const interval = secondsToTicks(rules.manaIntervalSeconds);
export const maxMana = rules.maxMana;

export class PlayerCards {
  mana = rules.startingMana;
  readonly hand: Card[];
  readonly deck: Card[];

  constructor(random: SeededRandom, deck: readonly Card[]) {
    this.deck = [...deck];
    for (let i = this.deck.length - 1; i > 0; i--) {
      const j = random.int(i + 1);
      [this.deck[i], this.deck[j]] = [this.deck[j]!, this.deck[i]!];
    }
    this.hand = this.deck.splice(0, rules.handSize);
  }

  #progress = 0;
  /** Доля пути до следующей единицы маны (0–1). Только для показа полоски. */
  get manaProgress(): number {
    return this.mana >= maxMana ? 0 : Math.min(1, this.#progress / interval);
  }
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
