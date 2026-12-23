// Vitest settings for the proof run only (npm run audit:marks). Kept apart from `npm test`: it uses the
// engine for a long time. It only READS the saved games and analyses; its report goes to a folder of its own.
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  test: {
    environment: 'node',
    include: ['scripts/audit/*.audit.ts'],
    testTimeout: 7_200_000,
  },
});
