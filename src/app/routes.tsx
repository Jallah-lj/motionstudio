/** Cloudflare Pages serves index.html for app routes, including direct Help Center links. */
export type RouteId = 'help' | 'editor' | 'share' | 'template' | 'style' | 'not-found'

export const ROUTES: readonly { path: string; id: 'editor' | 'help' }[] = [
  { path: '/', id: 'editor' },
  { path: '/editor', id: 'editor' },
  { path: '/help', id: 'help' },
]

export type ResolvedRoute = { id: 'help' } | { id: 'editor' } | { id: 'share'; shareId: string } | { id: 'template' | 'style'; designId: string } | { id: 'not-found' }

const SHARE_PATH = /^\/share\/([A-Za-z0-9]{20,40})$/

export function resolveRoute(pathname: string): RouteId {
  return matchRoute(pathname).id
}

/** Resolves a path, including the read-only viewer at /share/<id>. */
export function matchRoute(pathname: string): ResolvedRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/'
  const design = /^\/(template|style)\/([a-zA-Z0-9_-]{1,100})$/.exec(normalized)
  if (design) return { id: design[1] === 'style' ? 'style' : 'template', designId: design[2] }
  const share = SHARE_PATH.exec(normalized)
  if (share) return { id: 'share', shareId: share[1] }
  const route = ROUTES.find((item) => item.path === normalized)
  return route ? { id: route.id } : { id: 'not-found' }
}
