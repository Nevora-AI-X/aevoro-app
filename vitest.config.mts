import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { vitePlugin as assetBytes } from './scripts/asset-bytes.mjs'

export default defineConfig({
  plugins: [assetBytes],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // Server-only modules are tested directly in Node.
      'server-only': fileURLToPath(new URL('./tests/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup-env.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    // Its .wasm files go through the plugin above, as in the server functions.
    server: { deps: { inline: [/@jsquash/] } },
  },
})
