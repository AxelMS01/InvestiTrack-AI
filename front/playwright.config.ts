import { defineConfig } from '@playwright/test';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';

loadEnvFile(
  process.env.INVESTITRACK_ENV_FILE || fileURLToPath(new URL('../.env', import.meta.url)),
);

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:8080',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    actionTimeout: 25_000,
    navigationTimeout: 30_000,
  },
});
