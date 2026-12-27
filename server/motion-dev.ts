import { loadEnv } from 'vite'
import type { Connect, Plugin } from 'vite'
import { requestSchema } from '../src/motion-ai/contract.ts'
import { complete } from './openrouter.ts'

// Local development and preview only. A LAN client must never be able to spend the developer's credits.
export function motionDevServer(): Plugin {
  function install({ middlewares }: { middlewares: Connect.Server }) {
    const env = loadEnv('development', process.cwd(), 'OPENROUTER_')
    let remaining = 30
    middlewares.use('/api/motion', async (req, res) => {
      function reject(status: number) {
        res.statusCode = status
        res.end('{}')
      }
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'no-store')
      const host = req.headers.host ?? ''
      const peer = req.socket.remoteAddress
      if (!peer || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer) ||
          !/^(localhost|127\.0\.0\.1|\[::1\]):\d+$/.test(host) || req.headers.origin !== 'http://' + host) return reject(403)
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return reject(400)
      const key = env.OPENROUTER_API_KEY
      if (!key) return reject(503)
      if (remaining <= 0) return reject(429)
      const controller = new AbortController()
      res.once('close', () => controller.abort())
      try {
        const chunks: Buffer[] = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > 16384) return reject(413)
          chunks.push(chunk)
        }
        const input = requestSchema.safeParse(JSON.parse(Buffer.concat(chunks).toString()))
        if (!input.success) return reject(400)
        remaining--
        const response = await complete(input.data, key, env.OPENROUTER_MODEL,
          AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]))
        res.statusCode = response.status
        res.end(await response.text())
      } catch {
        reject(400)
      }
    })
  }
  return { name: 'motion-local-api', configureServer: install, configurePreviewServer: install }
}
