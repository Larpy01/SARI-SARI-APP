import { defineConfig } from 'vitest/config'

// Server tests run in plain Node (no browser), from the project root: npm run test:server
export default defineConfig({
  test: {
    environment: 'node',
    include: ['server/**/*.test.ts'],
    globals: true,
  },
})
