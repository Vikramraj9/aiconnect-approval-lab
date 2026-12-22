// Exercise the built files, with a loopback-only preview server.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  workers: 1,
  use: {
    channel: process.env.BROWSER_CHANNEL || undefined,
    viewport: { width: 1360, height: 940 },
  },
});
