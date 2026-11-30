import path from "node:path";

const here = import.meta.dirname;
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(here, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    testTimeout: 20000,
    env: {
      // Unit tests never touch a real database: PGlite in memory, one per test file.
      RELAYDESK_DB: "memory",
      DATABASE_URL: "",
    },
  },
});
