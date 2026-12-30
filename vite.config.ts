import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'

// One self-contained index.html: works from a link, from disk, and offline.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2022', chunkSizeWarningLimit: 8000 },
  // The machine that deploys is about half as fast as a normal computer
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60000 },
})
