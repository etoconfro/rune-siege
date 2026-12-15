import { runnerImport } from "vite";

const start = Number(process.argv[2] ?? 0);
if (!Number.isSafeInteger(start) || start < 0 || start > 0xffffffff - 200) {
  throw new Error("Укажите начальный seed для серии из 200 матчей");
}
const { module: balance } = await runnerImport("./src/balance.ts");
const games = Array.from({ length: 200 }, (_, i) => balance.simulate(start + i));
console.log(balance.report(games));
