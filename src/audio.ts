/**
 * Звук и музыка RUNE SIEGE. Основные звуки боя — короткие записи CC0 из public/sounds
 * (источники — в public/sounds/CREDITS.md). Остальное, а также запасной вариант, пока
 * записи не загрузились, синтезируется в браузере через Web Audio API.
 * Звук включается после первого касания или клика — так требуют браузеры.
 */

export type SoundName =
  | "pick"
  | "place"
  | "spawn"
  | "spawn-guard"
  | "spawn-crossbow"
  | "spawn-golem"
  | "spawn-rats"
  | "spawn-griffin"
  | "spawn-obelisk"
  | "sword"
  | "bite"
  | "crossbow"
  | "arrow"
  | "orb"
  | "golem"
  | "griffin"
  | "impact"
  | "death"
  | "whistle"
  | "explosion"
  | "tower"
  | "building"
  | "crown"
  | "overtime"
  | "victory"
  | "defeat";

/** Не даёт одинаковым звукам складываться в грохот: не больше max копий сразу. */
export class VoiceLimiter {
  private readonly playing = new Map<string, number[]>();
  constructor(
    private readonly max = 3,
    private readonly gap = 0.03,
  ) {}

  allow(name: string, now: number, duration: number): boolean {
    const ends = (this.playing.get(name) ?? []).filter((end) => end > now);
    const last = ends.length ? Math.max(...ends) - duration : -Infinity;
    if (ends.length >= this.max || now - last < this.gap) {
      this.playing.set(name, ends);
      return false;
    }
    ends.push(now + duration);
    this.playing.set(name, ends);
    return true;
  }
}

/** Настройки звука, сохраняются между визитами. */
export class AudioSettings {
  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem"> | null) {}
  private read(key: string) {
    try {
      return this.storage?.getItem(key) !== "off";
    } catch {
      return true;
    }
  }
  private write(key: string, on: boolean) {
    try {
      this.storage?.setItem(key, on ? "on" : "off");
    } catch {
      // Приватный режим браузера: настройка просто не запомнится.
    }
  }
  get sfx() {
    return this.read("rune-siege.sfx");
  }
  set sfx(on: boolean) {
    this.write("rune-siege.sfx", on);
  }
  get music() {
    return this.read("rune-siege.music");
  }
  set music(on: boolean) {
    this.write("rune-siege.music", on);
  }
}

const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// Мелодия в ре дорийском: восьмыми, 0 — пауза. Две фразы по 4 такта, A B A B.
const PHRASE_A = [
  [62, 0, 69, 0, 67, 65, 64, 0],
  [62, 0, 65, 67, 69, 0, 0, 0],
  [72, 0, 71, 69, 67, 0, 69, 0],
  [64, 0, 65, 64, 62, 0, 0, 0],
];
const PHRASE_B = [
  [69, 0, 74, 0, 72, 71, 69, 0],
  [67, 0, 69, 71, 72, 0, 0, 0],
  [74, 0, 76, 74, 72, 71, 69, 0],
  [67, 65, 64, 0, 62, 0, 0, 0],
];
const BASS_A = [50, 50, 48, 45];
const BASS_B = [50, 43, 48, 45];
const SONG = [PHRASE_A, PHRASE_B, PHRASE_A, PHRASE_B];
const BASSES = [BASS_A, BASS_B, BASS_A, BASS_B];

export class GameAudio {
  readonly settings: AudioSettings;
  private ctx?: AudioContext;
  private hidden = false;
  private sfx?: GainNode;
  /** Мягкая шина для звуков боя: верхние частоты срезаны. */
  private soft?: GainNode;
  private musicBus?: GainNode;
  private noise?: AudioBuffer;
  private readonly plucks = new Map<number, AudioBuffer>();
  private readonly limiter = new VoiceLimiter(3, 0.035);
  private musicTimer?: ReturnType<typeof setInterval>;
  private step = 0;
  private nextStepTime = 0;
  private tense = false;
  private drone: OscillatorNode[] = [];

  constructor(storage: Pick<Storage, "getItem" | "setItem"> | null = null) {
    this.settings = new AudioSettings(storage);
  }

  /** Вызывать из обработчика касания или клика: только тогда браузер разрешит звук. */
  unlock() {
    // На айфоне звук браузерной игры глушит переключатель «без звука» сбоку телефона.
    // Тип «playback» говорит системе, что это как видео: звук идёт и при выключенном звонке.
    const session = (globalThis.navigator as { audioSession?: { type: string } } | undefined)
      ?.audioSession;
    if (session && session.type !== "playback") session.type = "playback";
    if (this.ctx) {
      // На айфоне бывает состояние «interrupted» (звонок, другое приложение): тоже будим.
      if (this.ctx.state !== "running" && !this.hidden) {
        void this.ctx.resume();
        this.blip(this.ctx);
      }
      return;
    }
    const Ctx =
      globalThis.AudioContext ??
      (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    const master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.settings.sfx ? 0.55 : 0;
    this.sfx.connect(master);
    // Звуки боя идут через мягкий фильтр: срезаем верха, которые режут уши.
    const warm = ctx.createBiquadFilter();
    warm.type = "lowpass";
    warm.frequency.value = 2600;
    warm.Q.value = 0.4;
    this.soft = ctx.createGain();
    this.soft.gain.value = 0.8;
    this.soft.connect(warm).connect(this.sfx);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.settings.music ? 0.2 : 0;
    this.musicBus.connect(master);
    const n = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, n, n);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
    this.startMusic();
    this.loadSamples(ctx);
    void ctx.resume();
    this.blip(ctx);
  }

  /** Беззвучный короткий звук прямо в момент касания: так iOS окончательно включает звук. */
  private blip(ctx: AudioContext) {
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    src.connect(ctx.destination);
    src.start(0);
  }

  // ---------- Записанные звуки (CC0, public/sounds) ----------

  private readonly samples = new Map<string, AudioBuffer>();
  private static readonly SAMPLE_FILES = [
    "sword-1",
    "sword-2",
    "hit-1",
    "hit-2",
    "hit-3",
    "golem-hit-1",
    "golem-hit-2",
    "bite",
    "death",
    "spawn-guard",
    "spawn-crossbow",
    "crank",
    "spawn-golem",
    "golem-roar",
    "wings",
    "gust",
    "spawn-obelisk",
    "explosion",
    "tower-fall",
    "building-fall",
  ];

  /** Записи грузятся в фоне. Пока файла нет, играет синтезированный звук. */
  private loadSamples(ctx: AudioContext) {
    if (typeof fetch !== "function") return;
    const base = (import.meta.env?.BASE_URL as string | undefined) ?? "/";
    for (const name of GameAudio.SAMPLE_FILES)
      fetch(`${base}sounds/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
        .then((data) => ctx.decodeAudioData(data))
        .then((buffer) => this.samples.set(name, buffer))
        .catch(() => undefined);
  }

  /** Играет запись (случайную из списка) с лёгким разбросом высоты. false — записи ещё нет. */
  private sample(names: string | readonly string[], vol: number, t: number, delay = 0) {
    const list = typeof names === "string" ? [names] : names;
    const name = list[Math.floor(Math.random() * list.length)]!;
    const buffer = this.samples.get(name);
    if (!buffer || !this.ctx || !this.sfx) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rand(0.93, 1.07);
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(this.sfx);
    src.start(t + delay);
    return true;
  }

  /** Пауза, когда вкладка скрыта. */
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    if (!this.ctx) return;
    void (hidden ? this.ctx.suspend() : this.ctx.resume());
  }

  setSfx(on: boolean) {
    this.settings.sfx = on;
    if (this.ctx && this.sfx)
      this.sfx.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.02);
  }

  setMusic(on: boolean) {
    this.settings.music = on;
    if (this.ctx && this.musicBus)
      this.musicBus.gain.setTargetAtTime(on ? 0.2 : 0, this.ctx.currentTime, 0.1);
  }

  /** Овертайм: музыка быстрее и с барабаном. */
  setTense(tense: boolean) {
    this.tense = tense;
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = undefined;
    const ctx = this.ctx;
    for (const o of this.drone) o.stop(ctx ? ctx.currentTime + 0.6 : 0);
    this.drone = [];
  }

  // ---------- Кирпичики синтеза ----------

  private gain(t: number, attack: number, peak: number, decay: number, dest: AudioNode) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }

  private tone(
    type: OscillatorType,
    from: number,
    to: number,
    dur: number,
    vol: number,
    t: number,
    dest: AudioNode = this.sfx!,
    attack = 0.005,
  ) {
    const o = this.ctx!.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    o.connect(this.gain(t, attack, vol, dur, dest));
    o.start(t);
    o.stop(t + attack + dur + 0.05);
    return o;
  }

  private hiss(
    dur: number,
    vol: number,
    t: number,
    filter: BiquadFilterType,
    from: number,
    to = from,
    q = 1,
    dest: AudioNode = this.sfx!,
    attack = 0.003,
  ) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise!;
    src.playbackRate.value = rand(0.9, 1.1);
    const f = ctx.createBiquadFilter();
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    src.connect(f).connect(this.gain(t, attack, vol, dur, dest));
    src.start(t, Math.random() * 0.5);
    src.stop(t + attack + dur + 0.05);
  }

  /** Щипок струны (алгоритм Карплуса — Стронга): лютня, тетива арбалета. */
  private pluckBuffer(midi: number) {
    let buffer = this.plucks.get(midi);
    if (buffer) return buffer;
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * 1.6);
    buffer = ctx.createBuffer(1, length, rate);
    const out = buffer.getChannelData(0);
    const period = Math.max(2, Math.round(rate / midiHz(midi)));
    const ring = new Float32Array(period);
    let prev = 0;
    for (let i = 0; i < period; i++) {
      // Сглаженный шум — тёплый, «деревянный» тембр.
      prev = prev * 0.5 + (Math.random() * 2 - 1) * 0.5;
      ring[i] = prev;
    }
    const damping = midi < 55 ? 0.994 : 0.997;
    for (let i = 0, k = 0; i < length; i++) {
      const next = (k + 1) % period;
      const v = ring[k]!;
      out[i] = v;
      ring[k] = damping * 0.5 * (v + ring[next]!);
      k = next;
    }
    for (let i = 0; i < 64; i++) out[length - 1 - i]! *= i / 64;
    this.plucks.set(midi, buffer);
    return buffer;
  }

  private pluck(midi: number, vol: number, t: number, dest: AudioNode = this.sfx!, length = 1.5) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.pluckBuffer(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.setTargetAtTime(0, t + length * 0.6, length * 0.15);
    src.connect(g).connect(dest);
    src.start(t);
    src.stop(t + length + 0.3);
  }

  private bell(freq: number, vol: number, t: number) {
    [1, 2, 3, 4.16].forEach((ratio, i) =>
      this.tone(
        "sine",
        freq * ratio,
        freq * ratio,
        [1.3, 0.8, 0.5, 0.3][i]!,
        vol / (1 + i * 1.6),
        t,
        this.sfx,
        0.004,
      ),
    );
  }

  // ---------- Звуки ----------

  /** Длительность каждого звука — для ограничителя копий. */
  private static readonly LENGTH: Record<SoundName, number> = {
    pick: 0.06,
    place: 0.2,
    spawn: 0.35,
    "spawn-guard": 0.5,
    "spawn-crossbow": 0.45,
    "spawn-golem": 0.9,
    "spawn-rats": 0.5,
    "spawn-griffin": 0.6,
    "spawn-obelisk": 1,
    sword: 0.25,
    bite: 0.08,
    crossbow: 0.3,
    arrow: 0.25,
    orb: 0.3,
    golem: 0.6,
    griffin: 0.2,
    impact: 0.08,
    death: 0.3,
    whistle: 1,
    explosion: 1,
    tower: 2,
    building: 0.8,
    crown: 1.2,
    overtime: 0.8,
    victory: 1.6,
    defeat: 1.8,
  };

  play(name: SoundName, duration = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.settings.sfx || ctx.state !== "running") return;
    const t = ctx.currentTime + 0.005;
    if (!this.limiter.allow(name, t, GameAudio.LENGTH[name])) return;
    const v = rand(0.85, 1.1);
    switch (name) {
      case "pick":
        this.hiss(0.04, 0.12, t, "bandpass", 2600, 2600, 2);
        this.tone("sine", 900, 1250, 0.05, 0.04, t);
        break;
      case "place":
        this.tone("sine", 170, 55, 0.17, 0.35, t);
        this.hiss(0.1, 0.18, t, "lowpass", 900, 300);
        break;
      case "spawn":
        this.hiss(0.28, 0.12, t, "bandpass", 300, 1900, 1.5, this.sfx, 0.08);
        this.tone("sine", 130, 55, 0.16, 0.25, t + 0.22);
        this.hiss(0.12, 0.1, t + 0.22, "lowpass", 700, 200);
        break;
      // Свой звук появления у каждого бойца: его узнаёшь, не глядя на поле.
      case "spawn-guard": {
        if (this.sample("spawn-guard", 0.9, t)) break;
        // Лязг доспеха и короткий призыв рожка (квинта вверх).
        const soft = this.soft!;
        this.hiss(0.09, 0.1, t, "bandpass", 1300, 900, 3, soft);
        this.tone("triangle", 660, 650, 0.1, 0.05, t, soft);
        for (const [i, m] of [55, 62].entries()) {
          this.tone(
            "sawtooth",
            midiHz(m),
            midiHz(m),
            0.16 + i * 0.1,
            0.045,
            t + 0.08 + i * 0.13,
            soft,
            0.02,
          );
          this.tone(
            "triangle",
            midiHz(m + 12),
            midiHz(m + 12),
            0.16 + i * 0.1,
            0.03,
            t + 0.08 + i * 0.13,
            soft,
            0.02,
          );
        }
        break;
      }
      case "spawn-crossbow":
        if (this.sample("spawn-crossbow", 0.8, t) && this.sample("crank", 0.4, t, 0.12)) break;
        // Два щелчка ворота и натянутая тетива.
        for (const d of [0, 0.09])
          this.hiss(0.025, 0.12, t + d, "bandpass", 1600, 1400, 4, this.soft!);
        this.pluck(45, 0.25, t + 0.2, this.soft!, 0.4);
        break;
      case "spawn-golem":
        if (this.sample("spawn-golem", 0.6, t) && this.sample("golem-roar", 0.32, t, 0.12)) break;
        // Камни скрежещут, земля гудит, тяжёлый удар.
        this.hiss(0.6, 0.22, t, "lowpass", 300, 120, 1, this.sfx, 0.15);
        this.hiss(0.35, 0.08, t + 0.05, "bandpass", 500, 260, 3, this.soft!, 0.05);
        this.tone("sine", 70, 38, 0.55, 0.45, t + 0.3);
        this.tone("sine", 47, 30, 0.6, 0.25, t + 0.3);
        break;
      case "spawn-rats":
        // Писк вразнобой и шорох лапок.
        for (let i = 0; i < 4; i++) {
          const f = rand(1100, 1500);
          this.tone(
            "sine",
            f,
            f * rand(1.25, 1.45),
            0.06,
            0.035,
            t + i * 0.07 + rand(0, 0.03),
            this.soft!,
          );
        }
        this.hiss(0.35, 0.05, t, "bandpass", 1800, 1200, 2, this.soft!, 0.05);
        break;
      case "spawn-griffin":
        if (this.sample("wings", 0.5, t)) break;
        // Два мощных взмаха и короткий клёкот.
        for (const d of [0, 0.2])
          this.hiss(0.16, 0.16, t + d, "bandpass", 250, 700, 1, this.soft!, 0.05);
        this.tone("sine", 820, 1150, 0.08, 0.04, t + 0.38, this.soft!);
        this.tone("sine", 1150, 900, 0.1, 0.035, t + 0.46, this.soft!);
        break;
      case "spawn-obelisk":
        if (this.sample("spawn-obelisk", 0.42, t)) break;
        // Каменный гул и перезвон рун снизу вверх.
        this.tone("sine", 98, 98, 0.9, 0.12, t, this.sfx, 0.2);
        [74, 79, 83, 86].forEach((m, i) => this.bell(midiHz(m), 0.035, t + 0.1 + i * 0.08));
        break;
      case "sword": {
        if (this.sample(["sword-1", "sword-2"], 0.32, t)) break;
        // Свист замаха и глухой удар; металл — едва слышно.
        const soft = this.soft!;
        this.hiss(0.14, 0.14, t, "bandpass", 500 * v, 1500 * v, 1.2, soft, 0.05);
        this.tone("sine", 190 * v, 85, 0.12, 0.16, t + 0.1, soft);
        this.tone("triangle", 640 * v, 620 * v, 0.12, 0.025, t + 0.1, soft);
        break;
      }
      case "bite":
        if (this.sample("bite", 0.3, t)) break;
        this.hiss(0.06, 0.08, t, "bandpass", 900 * v, 650, 2, this.soft!);
        this.tone("sine", 420 * v, 300, 0.05, 0.04, t, this.soft!);
        break;
      case "crossbow":
        this.pluck(Math.round(40 + v * 2), 0.3, t, this.soft!, 0.3);
        this.hiss(0.1, 0.05, t + 0.01, "bandpass", 900, 1800, 1, this.soft!, 0.02);
        break;
      case "arrow":
        this.pluck(Math.round(47 + v * 2), 0.2, t, this.soft!, 0.22);
        this.hiss(0.08, 0.035, t + 0.01, "bandpass", 1000, 2000, 1, this.soft!, 0.02);
        break;
      case "orb":
        this.tone("sine", 420 * v, 900, 0.25, 0.05, t, this.soft!, 0.03);
        this.tone("sine", 630 * v, 1300, 0.22, 0.025, t, this.soft!, 0.03);
        break;
      case "golem":
        if (this.sample(["golem-hit-1", "golem-hit-2"], 0.5, t)) break;
        this.tone("sine", 82 * v, 32, 0.5, 0.5, t);
        this.hiss(0.6, 0.32, t, "lowpass", 450, 110);
        this.hiss(0.08, 0.14, t, "bandpass", 900, 600, 2);
        break;
      case "griffin":
        if (this.sample("gust", 0.22, t)) break;
        // Взмах крыльев и порыв ветра вместо резкого крика.
        this.hiss(0.18, 0.12, t, "bandpass", 350 * v, 900 * v, 1, this.soft!, 0.04);
        this.tone("sine", 520 * v, 380, 0.14, 0.035, t + 0.03, this.soft!);
        break;
      case "impact":
        if (this.sample(["hit-1", "hit-2", "hit-3"], 0.28, t)) break;
        this.hiss(0.05, 0.06, t, "bandpass", 700 * v, 450, 1.5, this.soft!);
        this.tone("sine", 240, 110, 0.06, 0.06, t, this.soft!);
        break;
      case "death":
        if (this.sample("death", 0.4, t)) break;
        this.hiss(0.25, 0.08, t, "lowpass", 1200, 300);
        this.tone("sine", 300 * v, 150, 0.15, 0.04, t);
        break;
      case "whistle": {
        const d = Math.max(0.3, duration);
        this.tone("sine", 1700, 480, d, 0.045, t, this.sfx, d * 0.6);
        this.hiss(d, 0.05, t, "bandpass", 3000, 700, 2, this.sfx, d * 0.7);
        break;
      }
      case "explosion":
        if (this.sample("explosion", 0.7, t)) break;
        this.tone("sine", 72, 28, 0.9, 0.6, t);
        this.hiss(1, 0.55, t, "lowpass", 3200, 150);
        for (let i = 0; i < 7; i++) this.hiss(0.04, 0.09, t + rand(0.05, 0.6), "highpass", 2200);
        break;
      case "tower":
        if (this.sample("tower-fall", 0.8, t)) break;
        this.tone("sine", 60, 24, 1.3, 0.6, t);
        this.hiss(0.4, 0.5, t, "lowpass", 2800, 300);
        this.hiss(2, 0.45, t + 0.05, "lowpass", 520, 80, 1, this.sfx, 0.08);
        for (let i = 0; i < 16; i++)
          this.hiss(0.06, 0.1, t + rand(0.15, 1.5), "bandpass", rand(600, 1600), 400, 2);
        break;
      case "building":
        if (this.sample("building-fall", 0.5, t)) break;
        this.hiss(0.6, 0.25, t, "lowpass", 900, 120);
        for (let i = 0; i < 6; i++)
          this.hiss(0.05, 0.08, t + rand(0.05, 0.6), "bandpass", rand(700, 1500), 400, 2);
        break;
      case "crown":
        this.bell(1046.5, 0.13, t);
        this.bell(1568, 0.1, t + 0.13);
        break;
      case "overtime":
        for (const [i, m] of [62, 69].entries()) {
          const f = this.ctx!.createBiquadFilter();
          f.type = "lowpass";
          f.frequency.value = 1300;
          f.connect(this.sfx);
          this.tone("sawtooth", midiHz(m), midiHz(m), 0.32, 0.07, t + i * 0.38, f, 0.03);
          this.tone(
            "sawtooth",
            midiHz(m) * 1.005,
            midiHz(m) * 1.005,
            0.32,
            0.05,
            t + i * 0.38,
            f,
            0.03,
          );
        }
        break;
      case "victory":
        [62, 66, 69, 74].forEach((m, i) => this.pluck(m, 0.5, t + i * 0.12));
        [74, 78, 81].forEach((m) => this.pluck(m, 0.35, t + 0.55, this.sfx, 1.6));
        this.bell(midiHz(86), 0.08, t + 0.55);
        break;
      case "defeat":
        [69, 65, 64, 62].forEach((m, i) => this.pluck(m, 0.45, t + i * 0.24, this.sfx, 1.2));
        this.pluck(50, 0.4, t + 0.96, this.sfx, 1.8);
        break;
    }
  }

  // ---------- Музыка ----------

  private startMusic() {
    const ctx = this.ctx!;
    // Тихий бурдон ре — ля, как у волынки или колёсной лиры.
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 380;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    f.connect(g).connect(this.musicBus!);
    this.drone = [38, 45, 50].map((m, i) => {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = midiHz(m) * (1 + (i - 1) * 0.002);
      o.connect(f);
      o.start();
      return o;
    });
    this.step = 0;
    this.nextStepTime = ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => this.schedule(), 25);
  }

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const eighth = 60 / (this.tense ? 108 : 92) / 2;
    while (this.nextStepTime < ctx.currentTime + 0.15) {
      const t = this.nextStepTime;
      const phrase = Math.floor(this.step / 32) % SONG.length;
      const bar = Math.floor(this.step / 8) % 4;
      const beat = this.step % 8;
      const note = SONG[phrase]![bar]![beat]!;
      if (note) this.pluck(note, 0.32, t, this.musicBus, 1.2);
      if (beat === 0 || beat === 4) this.pluck(BASSES[phrase]![bar]!, 0.45, t, this.musicBus, 1.6);
      // Рамочный барабан: глухой удар на сильные доли, лёгкий — на слабые.
      if (beat === 0) this.tone("sine", 110, 55, 0.22, 0.32, t, this.musicBus);
      if (beat === 4) this.tone("sine", 95, 55, 0.18, 0.18, t, this.musicBus);
      if (beat === 6 || (this.tense && beat % 2 === 1))
        this.hiss(0.04, 0.05, t, "bandpass", 2500, 2500, 1.5, this.musicBus);
      this.nextStepTime += eighth;
      this.step++;
    }
  }
}
