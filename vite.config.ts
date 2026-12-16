import { defineConfig } from "vitest/config";
import pkg from "./package.json" with { type: "json" };

/** Метка сборки: игра сверяет её с build.json на сайте и перезагружается, если вышла новая. */
const BUILD_ID = Date.now().toString(36);

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
  plugins: [
    {
      name: "build-id",
      apply: "build",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "build.json",
          source: JSON.stringify({ id: BUILD_ID }),
        });
      },
    },
  ],
  build: {
    // Three.js сам по себе ~500 КБ; предупреждение о размере не информативно.
    chunkSizeWarningLimit: 800,
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
