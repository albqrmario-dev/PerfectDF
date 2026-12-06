import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './benchmarks', outputDir: '.cache/perfectdf/benchmark-test-results', workers: 1, timeout: 300000,
  use: { browserName: 'chromium', baseURL: 'http://127.0.0.1:8877', headless: true },
  webServer: { command: 'python3 -m http.server 8877 --bind 127.0.0.1 --directory dist', port: 8877, reuseExistingServer: false },
});
