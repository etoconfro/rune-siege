// Выгружает реплеи-эталоны для Godot: node tools/export-replays.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { runnerImport } from "vite";

const { module: replays } = await runnerImport("./tools/replays.ts");
const dir = "godot/tests/replays";
mkdirSync(dir, { recursive: true });
const seeds = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 36, 100, 777, 1000, 1234, 4242, 5000, 9001, 31337, 65535,
];
for (const seed of seeds) {
  const r = replays.record(seed);
  writeFileSync(`${dir}/seed-${seed}.json`, JSON.stringify(r) + "\n");
  console.log(`seed ${seed}: ${r.ticks} тиков, ${r.commands.length} ходов, итог ${r.winner}`);
}
