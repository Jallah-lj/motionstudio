/**
 * Minimal client-side route table. Milestone 1 has a single screen, so a
 * router dependency isn't warranted; Cloudflare Pages serves index.html for
 * every unknown path (SPA fallback) and this table decides what to render.
 */
export type RouteId = 'editor' | 'share' | 'not-found'

export const ROUTES: readonly { path: string; id: RouteId }[] = [
  { path: '/', id: 'editor' },
  { path: '/editor', id: 'editor' },
]

export type ResolvedRoute = { id: 'editor' } | { id: 'share'; shareId: string } | { id: 'not-found' }

const SHARE_PATH = /^\/share\/([A-Za-z0-9]{20,40})$/

export function resolveRoute(pathname: string): RouteId {
  return matchRoute(pathname).id
}

/** Resolves a path, including the read-only viewer at /share/<id>. */
export function matchRoute(pathname: string): ResolvedRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  const share = SHARE_PATH.exec(normalized)
  if (share) return { id: 'share', shareId: share[1] }
  return ROUTES.find((route) => route.path === normalized) ? { id: 'editor' } : { id: 'not-found' }
}
