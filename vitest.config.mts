import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The "@/" path of tsconfig.json, so that a test can render a component (lib/render.test.ts).
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    // .claude/worktrees holds other checkouts of this repository; their tests are not ours.
    // e2e/ holds the Playwright accessibility gate (pnpm test:a11y), not Vitest tests.
    // (.mts: this file is ESM; Vite no longer warns about loading it as CommonJS.)
    exclude: ["**/node_modules/**", ".next/**", ".claude/**", "e2e/**"],
  },
});
