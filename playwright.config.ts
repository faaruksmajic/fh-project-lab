import { defineConfig } from "@playwright/test";

// Browser smoke tests run against the local dev server with the in-memory store
// and the dev auth bypass, so they never touch a real database or real data.
// E2E_PORT picks another port when 3100 is taken on the machine.
const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL },
  webServer: {
    command: `npx next dev -p ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { FAKTURE_STORE: "memory", AUTH_DEV_BYPASS: "1", NODE_ENV: "development" },
  },
});
