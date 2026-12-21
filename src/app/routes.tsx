/**
 * Minimal client-side route table. Milestone 1 has a single screen, so a
 * router dependency isn't warranted; Cloudflare Pages serves index.html for
 * every unknown path (SPA fallback) and this table decides what to render.
 */
export type RouteId = 'editor' | 'not-found'

export const ROUTES: readonly { path: string; id: RouteId }[] = [
  { path: '/', id: 'editor' },
  { path: '/editor', id: 'editor' },
]

export function resolveRoute(pathname: string): RouteId {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  return ROUTES.find((route) => route.path === normalized)?.id ?? 'not-found'
}
