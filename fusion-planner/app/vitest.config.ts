import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'
import { dedupe } from './vite.config'

// Packages Node's ESM loader can't take as built (a directory import in the UI kit's table, the
// viewer's camera-controls default export): Vite transforms them, as the app's bundle does.
const INLINE = [
  '@toolpath/ui',
  '@toolpath/dfm',
  '@toolpath/viewer',
  'camera-controls',
  /@table-library/,
]

// Two projects, as in quoting: pure logic in Node, components in jsdom.
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { dedupe },
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/**/*.test.ts'],
          // The theme read as text (`face-colors.test.ts`): Vitest gives other CSS as empty.
          css: { include: [/styles\/index\.css/] },
          server: { deps: { inline: INLINE } },
        },
      },
      {
        plugins: [react()],
        resolve: { dedupe },
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/**/*.test.tsx'],
          exclude: [...configDefaults.exclude],
          setupFiles: ['src/test/setup-dom.ts'],
          testTimeout: 30_000,
          server: { deps: { inline: INLINE } },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.*', 'src/main.tsx', 'src/test/**'],
      reporter: ['text', 'text-summary'],
    },
  },
})
