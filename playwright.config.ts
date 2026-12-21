import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    launchOptions: {
      // 시스템에 설치된 Chromium을 우선 사용하여 추가 브라우저 다운로드 없이 빠르게 E2E 테스트를 수행합니다.
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      env: {
        ...process.env,
        XDG_CONFIG_HOME: '/tmp/tichu-pw-config',
        XDG_CACHE_HOME: '/tmp/tichu-pw-cache',
      },
    },
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
