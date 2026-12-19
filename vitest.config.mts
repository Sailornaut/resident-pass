import { defineConfig } from "vitest/config";
import { fileURLToPath } from "url";

export default defineConfig({
  // Next preserves JSX for its own compiler. Vitest needs executable JSX here.
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
