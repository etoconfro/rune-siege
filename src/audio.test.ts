import { expect, it } from "vitest";
import { AudioSettings, GameAudio, VoiceLimiter } from "./audio";

it("не пускает больше трёх одинаковых звуков одновременно", () => {
  const limiter = new VoiceLimiter(3, 0.03);
  const results = [0, 0.04, 0.08, 0.12].map((t) => limiter.allow("bite", t, 0.5));
  expect(results).toEqual([true, true, true, false]);
  // Когда первый доиграл, место освобождается.
  expect(limiter.allow("bite", 0.55, 0.5)).toBe(true);
  // Другие звуки считаются отдельно.
  expect(limiter.allow("sword", 0.12, 0.5)).toBe(true);
});

it("пропускает копию, запущенную почти в тот же миг", () => {
  const limiter = new VoiceLimiter(3, 0.03);
  expect(limiter.allow("arrow", 1, 0.2)).toBe(true);
  expect(limiter.allow("arrow", 1.01, 0.2)).toBe(false);
  expect(limiter.allow("arrow", 1.05, 0.2)).toBe(true);
});

it("запоминает выключенные звуки и музыку", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
  const settings = new AudioSettings(storage);
  expect(settings.sfx).toBe(true);
  expect(settings.music).toBe(true);
  settings.music = false;
  expect(new AudioSettings(storage).music).toBe(false);
  expect(new AudioSettings(storage).sfx).toBe(true);
});

it("без AudioContext ничего не ломается", () => {
  const audio = new GameAudio(null);
  expect(() => {
    audio.unlock();
    audio.play("explosion");
    audio.setSfx(false);
    audio.setMusic(false);
    audio.setTense(true);
    audio.stopMusic();
  }).not.toThrow();
});
