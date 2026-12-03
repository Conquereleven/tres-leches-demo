import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/allergen-e2e", outputDir: "test-results/allergens", workers: 1, timeout: 60000,
  projects: [{ name: "chromium", use: { browserName: "chromium" } }, { name: "webkit", use: { browserName: "webkit" } }],
  use: { baseURL: "http://127.0.0.1:5291", headless: true, trace: "retain-on-failure" },
  webServer: { command: "node --import tsx tests/fixtures/allergen-server.ts", url: "http://127.0.0.1:5291/api/health", reuseExistingServer: false },
});
