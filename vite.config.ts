import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Reads the security headers declared for Cloudflare Pages (public/_headers)
 * so `vite preview` — and therefore the E2E suite — runs under the exact same
 * Content-Security-Policy as production.
 */
function productionSecurityHeaders(): Record<string, string> {
  const headers: Record<string, string> = {}
  const lines = readFileSync(new URL('./public/_headers', import.meta.url), 'utf8').split(/\r?\n/)
  let inGlobalBlock = false
  for (const line of lines) {
    if (!line.startsWith(' ') && line.trim()) inGlobalBlock = line.trim() === '/*'
    else if (inGlobalBlock && line.includes(':')) {
      const index = line.indexOf(':')
      headers[line.slice(0, index).trim()] = line.slice(index + 1).trim()
    }
  }
  return headers
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Devtools only run with the dev server, never in production builds.
    apply: 'serve',
  },
  plugins: [react()],
  resolve: {
    alias: {
      // Speech recognition only needs the plain engine. The WebGPU one is larger than Cloudflare Pages allows for one file.
      'onnxruntime-web/webgpu': 'onnxruntime-web/wasm',
    },
  },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: false,
    rolldownOptions: {
      output: {
        // Keep the rendering engine in its own long-cacheable chunk.
        codeSplitting: {
          groups: [
            { name: 'konva', test: /node_modules[\\/](konva|react-konva)[\\/]/ },
            // Loaded on demand by cloud-session.ts; keeps local-only startup light.
            { name: 'firestore', test: /node_modules[\\/](@firebase[\\/](firestore|webchannel-wrapper)|firebase[\\/]firestore)[\\/]?/ },
            { name: 'firebase', test: /node_modules[\\/](firebase|@firebase)[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
  preview: {
    headers: productionSecurityHeaders(),
  },
})
