import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      '@': `${root}src`,
      '@shared': `${root}shared`,
    },
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
})