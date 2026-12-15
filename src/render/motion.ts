// «Ощущение» бойцов: выпад при ударе, отдача, отлёт от попадания, приземление, плавный поворот.
// Только показ: позиции в симуляции не меняются, всё это — смещения модели на доли клетки.

export interface Swing {
  /** Сколько длится движение удара, мс. */
  duration: number;
  /** Вылет вперёд в клетках; отрицательный — отдача назад (выстрел). */
  reach: number;
  /** Доля движения, на которой удар «достаёт» цель: тогда искры, отлёт и замирание. */
  impact: number;
  /** На сколько клеток отлетает цель. */
  knock: number;
  /** Наклон корпуса в ударе (радианы, вперёд — плюс). */
  lean: number;
}

export const SWINGS: Record<string, Swing> = {
  "rune-guard": { duration: 380, reach: 0.38, impact: 0.42, knock: 0.3, lean: 0.22 },
  "rat-pack": { duration: 230, reach: 0.3, impact: 0.4, knock: 0.1, lean: 0.25 },
  "stone-golem": { duration: 560, reach: 0.24, impact: 0.5, knock: 0.55, lean: 0.18 },
  crossbowman: { duration: 300, reach: -0.2, impact: 0, knock: 0.18, lean: -0.14 },
  griffin: { duration: 320, reach: 0.25, impact: 0.35, knock: 0.2, lean: 0.25 },
};

const ease = (t: number) => 1 - (1 - t) ** 3;

/**
 * Смещение вперёд в момент удара. t — доля движения (0…1).
 * Ближний бой: короткий замах назад, резкий выпад, плавный возврат.
 * Выстрел (reach < 0): мгновенная отдача назад и возврат.
 */
export function lunge(t: number, reach: number) {
  if (t <= 0 || t >= 1) return 0;
  if (reach < 0) return t < 0.12 ? reach * (t / 0.12) : reach * (1 - ease((t - 0.12) / 0.88));
  if (t < 0.2) return -0.3 * reach * Math.sin((t / 0.2) * (Math.PI / 2));
  if (t < 0.42) return -0.3 * reach + 1.3 * reach * ease((t - 0.2) / 0.22);
  return reach * (1 - ease((t - 0.42) / 0.58));
}

/** Отлёт цели: быстро наружу, плавно назад. t — доля от 0 до 1. */
export function knockback(t: number) {
  if (t <= 0 || t >= 1) return 0;
  return t < 0.18 ? Math.sin((t / 0.18) * (Math.PI / 2)) : (1 - (t - 0.18) / 0.82) ** 2;
}

export const DROP_MS = 240;
export const LAND_MS = 260;

/**
 * Появление бойца: падает с высоты (вытянут в полёте), сплющивается при ударе о землю
 * и пружинит. ms — время с появления. Возвращает высоту и растяжение по вертикали.
 */
export function landing(ms: number) {
  if (ms < DROP_MS) {
    const t = ms / DROP_MS;
    return { lift: (1 - t * t) * 2.6, stretch: 1.14 };
  }
  const t = Math.min(1, (ms - DROP_MS) / LAND_MS);
  return { lift: 0, stretch: 1 - 0.3 * Math.cos(t * Math.PI * 1.5) * (1 - t) };
}

/** Плавный поворот по кратчайшей дуге. rate — насколько быстро (в 1/с). */
export function turn(current: number, target: number, rate: number, dt: number) {
  let diff = (target - current) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * (1 - Math.exp(-rate * dt));
}
