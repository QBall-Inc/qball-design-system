// Playwright config for the dashboard kit smoke test (just kit-smoke). Serves one UNPACKED kit
// (KIT_DIR) with the consuming dashboard's exact content policy and headers (scripts/kit-serve.mjs)
// and drives kits/dashboard/smoke/ in headless Chromium. Separate from the gallery and the
// elements package configs.
import { defineConfig, devices } from "@playwright/test";

const PORT = 8125;
const KIT_DIR = process.env["KIT_DIR"];
if (!KIT_DIR) throw new Error("KIT_DIR is not set: point it at an unpacked dashboard kit folder");

export default defineConfig({
  testDir: "./e2e-kit",
  testMatch: "**/*.spec.mjs",
  outputDir: "test-results/kit",
  forbidOnly: !!process.env["CI"],
  retries: 0,
  workers: 2,
  reporter: process.env["CI"] ? "github" : "list",
  use: { baseURL: `http://127.0.0.1:${PORT}` },
  webServer: {
    command: `node scripts/kit-serve.mjs "${KIT_DIR}" ${PORT}`,
    url: `http://127.0.0.1:${PORT}/smoke/index.html`,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
