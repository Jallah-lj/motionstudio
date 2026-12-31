import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TEMPLATES } from '../../src/engine/templates'
import { MAKERS } from '../../src/site/makers'
import { posterPath, sitePages } from '../../src/site/pages'

const pages = sitePages(readFileSync('index.html', 'utf8'))
const html = [...pages].filter(([name]) => name.endsWith('.html'))
const find = (page: string, pattern: RegExp) => pattern.exec(page)?.[1] ?? ''

describe('pages for search engines', () => {
  it('has one for every template and every common search', () => {
    expect(html).toHaveLength(TEMPLATES.length + MAKERS.length + 1)
  })

  it('gives each page its own title, description and address', () => {
    for (const pattern of [/<title>([^<]*)/, /<meta name="description" content="([^"]*)/, /<link rel="canonical" href="([^"]*)/, /<meta property="og:url" content="([^"]*)/]) {
      const found = html.map(([, page]) => find(page, pattern))
      expect(found.every(Boolean)).toBe(true)
      expect(new Set(found).size).toBe(found.length)
    }
    for (const [name, page] of html) expect(find(page, /<link rel="canonical" href="([^"]*)/)).toBe(`https://motionstudioapp.com/${name.replace('.html', '')}`)
  })

  it('keeps descriptions short enough to be shown whole', () => {
    for (const maker of MAKERS) expect(maker.description.length, maker.slug).toBeLessThanOrEqual(160)
  })

  it('has a picture of every template. If one is missing, run scripts/make-posters.mjs', () => {
    expect(TEMPLATES.filter(({ id }) => !existsSync(`public${posterPath(id)}`)).map(({ id }) => id)).toEqual([])
  })

  it('only links to pages that exist', () => {
    const known = new Set(['/', '/privacy', '/terms', '/favicon.svg', ...html.map(([name]) => `/${name.replace('.html', '')}`)])
    for (const [name, page] of html.filter(([name]) => !name.startsWith('template/'))) {
      const links = [...page.matchAll(/<a [^>]*href="(\/[^"#]*)/g)].map(([, link]) => link)
      expect(links.filter((link) => !known.has(link)), name).toEqual([])
    }
  })

  it('lists every page in the sitemap', () => {
    const sitemap = pages.get('sitemap.xml') ?? ''
    for (const [name] of html) expect(sitemap).toContain(`<loc>https://motionstudioapp.com/${name.replace('.html', '')}</loc>`)
    expect(readFileSync('public/robots.txt', 'utf8')).toContain('Sitemap: https://motionstudioapp.com/sitemap.xml')
  })

  it('stops the build when index.html loses a tag that is filled in', () => {
    expect(() => sitePages('<title>MotionStudio</title>')).toThrow(/nothing that matches/)
  })
})
