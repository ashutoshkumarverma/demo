import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
      '@masq/shared-types': path.resolve(import.meta.dirname, 'packages/shared-types/src/index.ts'),
      '@masq/api-contracts': path.resolve(import.meta.dirname, 'packages/api-contracts/src/index.ts'),
    },
  },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
  },
});
