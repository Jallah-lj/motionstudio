import { defineConfig } from 'vitest/config'

export default defineConfig({
  define: { __APP_BUILD__: JSON.stringify('test') },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.ts'],
    restoreMocks: true,
  },
})
