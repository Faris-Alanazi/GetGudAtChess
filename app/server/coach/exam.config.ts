// Vitest settings for the coach exam only (npm run coach:exam). Kept apart so `npm test` never spends money.
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  test: {
    environment: 'node',
    include: ['server/coach/exam.spec.ts'],
    testTimeout: 1_800_000,
  },
});
