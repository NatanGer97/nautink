import { defineConfig, mergeConfig } from 'vitest/config';

import shared from '../../vitest.shared.config.ts';

export default mergeConfig(
  shared,
  defineConfig({
    test: {
      // Lines at 100: `pnpm test:coverage-gate` proves the bar with a three-line uncovered file.
      coverage: { thresholds: { lines: 100, functions: 100, branches: 95, statements: 100 } },
    },
  }),
);
