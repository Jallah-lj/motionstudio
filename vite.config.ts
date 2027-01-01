import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { onRequestGet as musicChart } from './functions/api/music-chart.ts'
import type { Connect } from 'vite'
import react from '@vitejs/plugin-react'
import { motionDevServer } from './server/motion-dev.ts'
import { createServer, defineConfig } from 'vite'
import type { Plugin } from 'vite'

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

/** Writes /sw.js, which keeps the app's files so it opens without internet. */
function serviceWorker(): Plugin {
  return {
    name: 'motionstudio-service-worker',
    apply: 'build',
    // After the page itself was added to the bundle.
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((name) => name.startsWith('assets/') && !/-(?:cyrillic|vietnamese|math|symbols|extra)(?:-|$).*\.woff2$/.test(name)).map((name) => `/${name}`).sort()
      // Speech recognition and background removal are large and need a download anyway.
      const fixed = ['/theme.js', '/favicon.svg', '/manifest.webmanifest', '/icons/icon-192.png']
      const essential = [...files.filter((name) => !/\.wasm$|(captions|cutout|voice)\.worker/.test(name)), ...fixed]
      const source = readFileSync(new URL('./src/service-worker.js', import.meta.url), 'utf8')
      const page = bundle['index.html']
      const hash = createHash('sha256').update(source).update(files.join()).update(page?.type === 'asset' ? page.source : '')
      // These have no hash in their name, so a change only shows in their content.
      for (const name of fixed) hash.update(readFileSync(new URL(`./public${name}`, import.meta.url)))
      const version = hash.digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source.replace('__VERSION__', version).replace('__ESSENTIAL__', JSON.stringify(essential)).replace('__FILES__', JSON.stringify(files)),
      })
    },
  }
}

/** Writes a page for every template and for common searches, and the sitemap. The words are in src/site. */
function websitePages(): Plugin {
  return {
    name: 'motionstudio-website-pages',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      const app = bundle['index.html']
      if (app?.type !== 'asset') throw new Error('index.html is missing from the build')
      const font = (name: string) => {
        const file = Object.keys(bundle).find((path) => path.startsWith(`assets/${name}`) && path.endsWith('.woff2'))
        return file && `/${file}`
      }
      // public/terms.html and public/privacy.html cannot know a hashed name.
      for (const [name, file] of [['text', font('geist-latin-wght-normal')], ['title', font('bodoni-moda-latin-opsz-normal')]]) {
        const asset = file && bundle[file.slice(1)]
        if (asset && asset.type === 'asset') this.emitFile({ type: 'asset', fileName: `fonts/${name}.woff2`, source: asset.source })
      }
      // The templates are app code, so Vite itself loads them.
      const loader = await createServer({ configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
      try {
        const { sitePages } = (await loader.ssrLoadModule('/src/site/pages.ts')) as { sitePages: (app: string, fonts: { sans?: string; display?: string }) => Map<string, string> }
        for (const [fileName, source] of sitePages(String(app.source), { sans: font('geist-latin-wght-normal'), display: font('bodoni-moda-latin-opsz-normal') })) this.emitFile({ type: 'asset', fileName, source })
      } finally {
        await loader.close()
      }
    },
  }
}

// Match the production Pages function in local development and the production preview.
const chartMiddleware: Connect.NextHandleFunction = async (req, res, next) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (req.method !== 'GET' || url.pathname !== '/api/music-chart') return next()
  const reply = await musicChart({ request: new Request(url) })
  res.writeHead(reply.status, Object.fromEntries(reply.headers))
  res.end(await reply.text())
}

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Devtools only run with the dev server, never in production builds.
    apply: 'serve',
  },
  define: {
    // Cloudflare Pages sets the commit; it tells which version a problem report is about.
    __APP_BUILD__: JSON.stringify(process.env.CF_PAGES_COMMIT_SHA?.slice(0, 7) ?? 'local'),
  },
  plugins: [react(), serviceWorker(), websitePages(), motionDevServer(), {
    name: 'music-charts',
    configureServer(server) { server.middlewares.use(chartMiddleware) },
    configurePreviewServer(server) { server.middlewares.use(chartMiddleware) },
  }],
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
