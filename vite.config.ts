import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { olderCss } from './scripts/older-css.mjs'

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// Mode "older" builds for webOS 5 to 23; every other mode for webOS 24 and newer.
export default defineConfig(({ mode }) => ({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [vue(), ...(mode === 'older' ? [{
    name: 'older-tv', enforce: 'post' as const,
    transform: (code: string, id: string) => id.endsWith('/src/main.ts') ? `import './older-tv'\n${code}` : undefined,
    generateBundle(_: unknown, bundle: Record<string, { type: string; fileName: string; source?: unknown }>) {
      for (const file of Object.values(bundle)) if (file.type === 'asset' && file.fileName.endsWith('.css')) file.source = olderCss(String(file.source))
    },
  }] : [])],
  build: { target: mode === 'older' ? 'chrome68' : 'chrome108', cssCodeSplit: false, modulePreload: false, rolldownOptions: { output: { format: 'iife' } } },
  server: {
    host: '127.0.0.1', port: 5173, strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:5174' },
    watch: { ignored: ['**/.state/**', '**/build/**', '**/artifacts/**', '**/tests/**', '**/docs/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.state/**'] },
  },
}))
