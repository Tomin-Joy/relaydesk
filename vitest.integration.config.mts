import path from "node:path";

const here = import.meta.dirname;
import { defineConfig } from "vitest/config";

// Opt-in: hits a RUNNING RelayDesk server. Set RELAYDESK_TEST_URL and RELAYDESK_TEST_TOKEN (an agent token),
// otherwise every test skips itself.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(here, "src") } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 60000,
  },
});
