import * as THREE from "three";

// «Ощущение» бойцов: выпад при ударе, отдача, отлёт от попадания, приземление, плавный поворот.
// Только показ: позиции в симуляции не меняются, всё это — смещения модели в кадре.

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
  "rune-guard": { duration: 380, reach: 0.38, impact: 0.42, knock: 0.42, lean: 0.22 },
  "rat-pack": { duration: 230, reach: 0.3, impact: 0.4, knock: 0.1, lean: 0.25 },
  "stone-golem": { duration: 560, reach: 0.24, impact: 0.5, knock: 0.75, lean: 0.18 },
  crossbowman: { duration: 300, reach: -0.2, impact: 0, knock: 0.18, lean: -0.14 },
  griffin: { duration: 320, reach: 0.25, impact: 0.35, knock: 0.28, lean: 0.25 },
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

export const DROP_MS = 170;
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

/** Дуга при постоянной тяжести, затем один короткий отскок. Время в секундах. */
export function bounce(t: number, flight: number, height: number) {
  if (t < 0) return 0;
  if (t > flight) {
    t -= flight;
    flight *= 0.32;
    height *= 0.32 ** 2;
  }
  const u = Math.min(1, t / flight);
  return 4 * height * u * (1 - u);
}

const smooth = (t: number) => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};

/** Один импульс на модель. Не накапливаем смещения при повторных попаданиях. */
export class Recoil {
  x = 0;
  z = 0;
  lift = 0;
  tilt = 0;
  private start = -Infinity;
  private dx = 0;
  private dz = 0;
  private high = false;
  private originX = 0;
  private originZ = 0;
  private originY = 0;
  private falling = false;
  private landed = false;

  blast(now: number, dx: number, dz: number, id: string, calm: boolean) {
    const distance =
      id === "rat-pack" ? 1.5 : id === "crossbowman" ? 1.4 : id === "stone-golem" ? 0.14 : 1.1;
    this.kick(now, dx, dz, calm ? distance * 0.1 : distance, !calm && id !== "stone-golem");
  }

  kick(now: number, dx: number, dz: number, distance: number, high: boolean, lethal = false) {
    // Слабое попадание не должно обрывать уже начавшееся падение.
    if (this.falling || (!lethal && !high && this.high && now - this.start < 950)) return;
    const length = Math.hypot(dx, dz);
    this.dx = length ? (dx * distance) / length : distance;
    this.dz = length ? (dz * distance) / length : 0;
    this.start = now;
    this.high = high;
    this.landed = false;
    this.originX = this.x;
    this.originZ = this.z;
    this.originY = this.lift;
  }

  die(now: number, fallbackYaw: number, weight: number, calm = false) {
    const recent = now - this.start <= 550;
    this.high = recent && this.high && !calm;
    if (!this.high) {
      const angle = recent ? Math.atan2(this.dx, this.dz) : fallbackYaw + Math.PI;
      const distance = (calm ? 0.18 : 1.35) * weight;
      this.dx = Math.sin(angle) * distance;
      this.dz = Math.cos(angle) * distance;
    }
    this.start = now;
    this.falling = true;
    this.landed = false;
    // Начинаем с текущего положения, включая незавершённый отлёт.
    this.originX = this.originZ = 0;
    this.originY = this.lift;
    this.x = this.z = this.tilt = 0;
  }

  update(now: number) {
    const t = (now - this.start) / 1000;
    if (!Number.isFinite(t)) return false;
    const slide = this.high || this.falling;
    const flight = this.high ? 0.7 : 0.52;
    const rise = this.falling ? 1 : 1 - smooth((t - 0.9) / 0.45);
    const travel = slide
      ? (1 - (1 - Math.min(1, t / (flight + 0.12))) ** 2) * rise
      : knockback(t / 0.28);
    const carry = 1 - smooth(t / 0.18);
    this.x = this.originX * carry + this.dx * travel;
    this.z = this.originZ * carry + this.dz * travel;
    this.lift = this.originY * carry + (slide ? bounce(t, flight, this.high ? 1.8 : 0.72) : 0);
    // Полный оборот, затем плашмя на землю. У погибшего есть свой клип падения.
    const spin = Math.PI * 2 * smooth(t / flight);
    this.tilt = this.high && t < flight ? spin : 0;
    if (this.high && !this.falling) this.tilt += 1.4 * smooth(t / flight) * rise;
    if (!slide || this.landed || t < flight) return false;
    this.landed = true;
    return true;
  }
}

/** Бойцы уже расталкиваются в игре. Фильтруем мелкие боковые толчки отдельно от отдачи. */
export class Glide {
  x = 0;
  z = 0;
  bank = 0;
  private initialized = false;

  follow(x: number, z: number, air: boolean, dt: number) {
    const blend = this.initialized ? 1 - Math.exp(-(air ? 9 : 24) * dt) : 1;
    this.initialized = true;
    this.x += (x - this.x) * blend;
    this.z += (z - this.z) * blend;
  }

  roll(turnRate: number, dt: number) {
    const target = Math.max(-0.86, Math.min(0.86, -turnRate * 0.18));
    this.bank += (target - this.bank) * (1 - Math.exp(-8 * dt));
    return this.bank;
  }
}

/** Клип падения длится 900 мс, затем 1,2 с в покое и короткое исчезновение. */
export function deathScale(ms: number) {
  return 1 - smooth((ms - 2100) / 200);
}

// Вращаем вокруг центра тела, а не вокруг ступней. Ось перпендикулярна удару.
const axis = new THREE.Vector3();
export function tumble(pose: THREE.Group, r: Recoil, yaw: number, rat: boolean) {
  const angle = Math.atan2(r.x, r.z) - yaw;
  axis.set(Math.cos(angle), 0, -Math.sin(angle));
  pose.quaternion.setFromAxisAngle(axis, r.tilt);
  const pivot = rat ? 0.4 : 0.95;
  pose.position.set(0, -pivot, 0).applyQuaternion(pose.quaternion);
  pose.position.y += pivot * (1 - 0.55 * Math.abs(Math.sin(r.tilt)));
}
