import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import courseMeta from './scripts/course-meta-plugin'
import serviceWorker from './scripts/service-worker-plugin'
import type { Plugin } from 'vite'
import { createHash } from 'node:crypto'

// The security policy goes into the built page only: the dev server needs inline scripts.
// Inline scripts in index.html (the theme switch) are allowed by their sha256,
// worked out here at build time so the hash never goes stale.
const securityPolicy = (): Plugin => ({
  name: 'bossgit-csp',
  apply: 'build',
  transformIndexHtml(html) {
    const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`)
    const csp = [
      "default-src 'self'", `script-src 'self' ${hashes.join(' ')}`, "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self'", "worker-src 'self' blob:",
      "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'",
    ].join('; ')
    return html.replace('<meta name="referrer"', `<meta http-equiv="Content-Security-Policy" content="${csp}" />\n    <meta name="referrer"`)
  },
})

// base './' makes the build work from any folder, so the GitHub Pages
// address keeps working even if the repository is renamed.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), courseMeta(), securityPolicy(), serviceWorker()],
  define: { global: 'globalThis' },
  build: { chunkSizeWarningLimit: 1500 },
})
