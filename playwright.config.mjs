import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:8765', headless: true, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', testMatch: ['browser-ui.spec.mjs', 'compatibility.spec.mjs', 'accessibility.spec.mjs'], use: { browserName: 'chromium' } },
    ...['firefox', 'webkit'].map(browserName => ({
      name: browserName,
      // Firefox's current driver crashes during axe scans on PDF pages (#44135).
      testMatch: browserName === 'firefox' ? ['compatibility.spec.mjs'] : ['compatibility.spec.mjs', 'accessibility.spec.mjs'],
      use: { browserName },
    })),
  ],
  webServer: { command: 'python3 -m http.server 8765 --bind 127.0.0.1 --directory dist', port: 8765, reuseExistingServer: false },
});
