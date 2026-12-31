import { chartListings, markets } from '../../src/services/music/world-catalog.ts'

/** Apple RSS does not support cross-origin browser reads. Return chart metadata only. */
export async function onRequestGet({ request }: { request: Request }): Promise<Response> {
  const country = new URL(request.url).searchParams.get('country')
  if (!country || !markets.has(country)) return new Response(null, { status: 400 })
  const url = `https://rss.marketingtools.apple.com/api/v2/${country.toLowerCase()}/music/most-played/50/songs.json`
  // One retry for a transient failure, inside the client's 15 second timeout.
  for (let attempt = 0; attempt < 2 && !request.signal.aborted; attempt++) {
    try {
      // Workers supports manual redirect handling. Never follow a redirect to a different feed.
      const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(6500) })
      if (!response.ok) {
        if (response.status >= 500) continue
        break
      }
      const songs = chartListings(await response.json(), country)
      return Response.json(songs, { headers: { 'Cache-Control': 'public, max-age=900', 'X-Content-Type-Options': 'nosniff' } })
    } catch (error) {
      if (!(error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError'))) break
    }
  }
  return new Response(null, { status: 502, headers: { 'Cache-Control': 'no-store' } })
}
