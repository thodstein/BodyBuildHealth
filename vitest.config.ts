import { defineConfig } from 'vitest/config';
import { availableParallelism } from 'node:os';
import path from 'path';

// Threads share one Node process (no per-file fork overhead): ~3× faster and
// leaner on memory than a single fork. Leave headroom for the dev server/editor.
const maxThreads = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    pool: 'threads',
    poolOptions: {
      threads: {
        maxThreads,
        minThreads: 1,
      },
    },
    // Тяжёлые DOM-экраны (кардио-хаб, дневник, taper) под параллельной нагрузкой
    // не укладывались в дефолтные 5 с — это давало «плавающие» падения без реальных
    // регрессий. 15 с всё ещё отсекает настоящие зависания.
    testTimeout: 15000,
    hookTimeout: 15000,
    exclude: ['**/node_modules/**', '**/.tmp/**', '**/dist/**', '**/.git/**'],
    coverage: {
      provider: 'v8',
    },
  },
});
