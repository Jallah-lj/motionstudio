import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.wasm': 'application/wasm',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

/** Security headers for every page, from the same file the website uses. */
function readSecurityHeaders(root: string): Record<string, string> {
  const headers: Record<string, string> = {}
  let inGlobalBlock = false
  for (const line of readFileSync(join(root, '_headers'), 'utf8').split(/\r?\n/)) {
    if (line.trim() && !line.startsWith(' ')) inGlobalBlock = line.trim() === '/*'
    else if (inGlobalBlock && line.includes(':')) headers[line.slice(0, line.indexOf(':')).trim()] = line.slice(line.indexOf(':') + 1).trim()
  }
  if (!headers['Content-Security-Policy']) throw new Error('The web build has no Content-Security-Policy.')
  return headers
}

/** Serves the bundled web build. Requests can't reach files outside `root`. */
export function createWebContentHandler(root: string): (request: Request) => Promise<Response> {
  const headers = readSecurityHeaders(root)
  return async (request) => {
    let pathname: string
    try {
      pathname = decodeURIComponent(new URL(request.url).pathname)
    } catch {
      return new Response('Bad request', { status: 400 })
    }
    const file = normalize(join(root, pathname))
    if (!file.startsWith(root + sep) && file !== root + sep && file !== root) return new Response('Not found', { status: 404 })
    // Paths without an extension are app routes.
    const target = extname(file) ? file : join(root, 'index.html')
    try {
      const body = new Uint8Array(await readFile(target))
      return new Response(body, { headers: { ...headers, 'Content-Type': MIME_TYPES[extname(target)] ?? 'application/octet-stream' } })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  }
}
