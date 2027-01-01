import { TEMPLATE_CATEGORIES, TEMPLATES } from '../engine/templates'
import type { ProjectTemplate } from '../engine/templates'
import { MAKERS } from './makers'
import type { Maker } from './makers'
import { templateSummary, templateTitle } from './template-text'

const ORIGIN = 'https://motionstudioapp.com'
export const posterPath = (id: string) => `/posters/${id}.jpg`
/** The short side of every poster. */
export const POSTER_SIDE = 480

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

function posterSize(template: ProjectTemplate) {
  const { width, height } = template.create()
  const scale = POSTER_SIDE / Math.min(width, height)
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** The app's own page, with words about one template for search engines and shared links. */
function templatePage(app: string, template: ProjectTemplate): string {
  const [title, summary, address] = [escape(templateTitle(template)), escape(templateSummary(template)), `${ORIGIN}/template/${template.id}`]
  const { width, height } = posterSize(template)
  const property = (name: string, value: string | number) => [new RegExp(`(<meta property="${name}" content=")[^"]*`), `$1${value}`] as const
  const changes: (readonly [RegExp, string])[] = [
    [/<title>[^<]*/, `<title>${title}`],
    [/(<meta name="description" content=")[^"]*/, `$1${summary}`],
    [/(<link rel="canonical" href=")[^"]*/, `$1${address}`],
    property('og:url', address),
    property('og:title', title),
    property('og:description', summary),
    property('og:image', ORIGIN + posterPath(template.id)),
    property('og:image:width', width),
    property('og:image:height', height),
    property('og:image:alt', escape(`The ${template.name} template`)),
    [/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ''],
    [/<noscript>[\s\S]*?<\/noscript>/, `<noscript><h1>${escape(template.name)}</h1><p>${summary}</p><p>Enable JavaScript to use this template, or <a href="/templates">see all templates</a>.</p></noscript>`],
  ]
  return changes.reduce((page, [find, put]) => {
    // A renamed tag in index.html must not quietly leave 100 pages with the words of Home.
    if (!find.test(page)) throw new Error(`index.html has nothing that matches ${find}`)
    return page.replace(find, put)
  }, app)
}

const STYLE = `
:root{color-scheme:dark;--page:#0b0a08;--panel:#14120f;--line:#2f2a23;--text:#f6f1e6;--muted:#ada594;--accent:#e3c672;--gold:linear-gradient(180deg,#ecd48a,#d2ac45 55%,#c39a33)}
[data-theme=light]{color-scheme:light;--page:#f7f3eb;--panel:#fffdf8;--line:#ded5c2;--text:#191610;--muted:#5f584a;--accent:#7a5a06}
*{box-sizing:border-box}
html{scroll-padding-top:56px;overflow-x:clip}
body{margin:0;background:var(--page);color:var(--text);font:16px/1.6 'Geist Variable','Segoe UI',system-ui,sans-serif}
a{color:inherit}
a:focus-visible{outline:2px solid var(--accent);outline-offset:4px;border-radius:4px}
.wrap{max-width:1200px;margin:0 auto;padding:0 clamp(18px,4vw,40px)}
.bar{display:flex;align-items:center;gap:8px 24px;min-height:72px}
.bar a{display:inline-flex;align-items:center;min-height:44px;text-decoration:none}
.brand{gap:10px;font-weight:600;letter-spacing:-.01em}
.bar .all{margin-left:auto;color:var(--muted);font-size:15px}
.bar .open{min-height:40px;padding:0 18px;border-radius:10px;background:var(--gold);color:#17120a;font-size:15px;font-weight:600}
.bar .open:hover{background:linear-gradient(180deg,#f4e0a2,#dcb956 55%,#cda43c)}
.bar .all:hover{color:var(--text)}
h1,h2{font-family:'Bodoni Moda Variable',Didot,Georgia,serif;font-weight:500;letter-spacing:-.02em;text-wrap:balance}
h1{margin:0;font-size:clamp(36px,5.4vw,66px);line-height:1.06}
h2{margin:0 0 24px;font-size:clamp(26px,3vw,36px);line-height:1.15}
h3{margin:0 0 6px;font-size:17px;line-height:1.35;font-weight:600}
p{margin:0;text-wrap:pretty}
section{padding:clamp(36px,5vw,64px) 0 0}
.hero{display:grid;align-items:center;gap:36px clamp(32px,6vw,88px);padding-top:clamp(20px,4vw,48px)}
.hero.split{grid-template-columns:minmax(0,1.25fr) minmax(0,.75fr)}
.lead{max-width:56ch;margin-top:20px;color:var(--muted);font-size:clamp(17px,1.5vw,19px)}
.go{display:inline-flex;align-items:center;min-height:52px;margin-top:30px;padding:0 26px;border-radius:12px;background:var(--gold);box-shadow:inset 0 1px 0 rgb(255 255 255/50%),0 6px 18px rgb(190 145 40/16%);color:#17120a;font-weight:600;text-decoration:none;transition:scale 150ms ease-out}
.go:hover{background:linear-gradient(180deg,#f4e0a2,#dcb956 55%,#cda43c)}
.go:active{scale:.96}
.shot img{display:block;width:auto;max-width:100%;height:auto;max-height:min(62vh,560px);margin:0 auto;border-radius:16px;box-shadow:0 18px 50px rgb(0 0 0/35%)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,190px),1fr));gap:28px 18px;margin:0;padding:0;list-style:none}
@media (min-width:1000px){.six{grid-template-columns:repeat(6,minmax(0,1fr))}}
@media (min-width:521px) and (max-width:999px){.six{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:520px){.grid{grid-template-columns:1fr 1fr;gap:22px 12px}}
.card{display:block;text-decoration:none}
.card span{display:block;overflow:hidden;border-radius:14px;background:var(--panel);box-shadow:0 0 0 1px var(--line);transition:box-shadow 150ms ease-out}
.card:hover span{box-shadow:0 0 0 2px var(--accent)}
.card img{display:block;width:100%;height:100%;object-fit:cover;transition:scale 400ms ease-out}
.card:hover img{scale:1.03}
.six .card span{aspect-ratio:4/5}
.rows{display:flex;flex-wrap:wrap;gap:28px 16px;margin:0;padding:0;list-style:none}
.rows li{flex:var(--ratio) 1 calc(var(--ratio)*var(--row,220px));max-width:calc(var(--ratio)*var(--row,220px)*1.5)}
.rows::after{content:'';flex:100 1 0}
.rows .card span{aspect-ratio:var(--ratio)}
.kinds{position:sticky;z-index:2;top:0;margin:28px calc(50% - 50vw) 0;padding:10px max(18px,calc(50vw - 560px));overflow-x:auto;background:var(--page);box-shadow:0 1px 0 var(--line);scrollbar-width:none}
.kinds .links{flex-wrap:nowrap;gap:8px}
.kinds a{min-height:40px;padding:0 16px;border-radius:999px;background:var(--panel);box-shadow:inset 0 0 0 1px var(--line);color:var(--text);text-decoration:none;white-space:nowrap}
.kinds a:hover{box-shadow:inset 0 0 0 1px var(--accent)}
.card b{display:block;margin-top:10px;font-size:15px;line-height:1.35;font-weight:600}
.card small{display:block;color:var(--muted);font-size:14px;line-height:1.4}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:24px 40px;margin:0;padding:0;list-style:none}
.steps li{padding-top:18px;border-top:1px solid var(--line)}
.steps p,dd{color:var(--muted)}
dl{display:grid;gap:24px;max-width:68ch;margin:0}
dt{font-weight:600}
dd{margin:4px 0 0}
.links{display:flex;flex-wrap:wrap;gap:0 24px;list-style:none}
nav .links{margin:0;padding:0}
.links a{display:inline-flex;align-items:center;min-height:44px;color:var(--muted);font-size:15px;text-underline-offset:3px;text-decoration-color:var(--line)}
.links a:hover{color:var(--text);text-decoration-color:currentColor}
footer{margin-top:clamp(48px,7vw,88px);border-top:1px solid var(--line)}
footer .wrap{display:grid;grid-template-columns:1.6fr repeat(3,1fr);gap:32px;padding-top:44px;padding-bottom:56px}
footer h2{margin:0 0 8px;font:600 15px/1.4 'Geist Variable','Segoe UI',system-ui,sans-serif;letter-spacing:0}
footer .links{display:block;margin:0;padding:0}
footer .links a{text-decoration:none}
footer p{max-width:32ch;margin-top:10px;color:var(--muted);font-size:15px}
footer .brand{display:inline-flex;align-items:center;text-decoration:none}
@media (max-width:860px){footer .wrap{grid-template-columns:1fr 1fr}.rows{--row:150px}}
@media (max-width:520px){.rows{--row:170px;gap:22px 12px}.rows small{display:none}.bar .all{display:none}.bar .open{margin-left:auto}}
@media (max-width:760px){.hero.split{grid-template-columns:minmax(0,1fr)}.shot img{max-height:380px}}
@media (prefers-reduced-motion:reduce){.go,.card img{transition:none}.card:hover img{scale:none}}
`.trim()

export interface PageFonts {
  sans?: string
  display?: string
}

function shell({ path, title, description, picture, fonts, body }: { path: string; title: string; description: string; picture: string; fonts: PageFonts; body: string }): string {
  const faces = [['Geist Variable', '100 900', fonts.sans], ['Bodoni Moda Variable', '400 900', fonts.display]]
    .filter(([, , file]) => file)
    .map(([family, weight, file]) => `@font-face{font-family:'${family}';font-weight:${weight};font-display:swap;src:url(${file}) format('woff2')}`)
    .join('\n')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escape(title)}</title>
    <meta name="description" content="${escape(description)}" />
    <link rel="canonical" href="${ORIGIN}${path}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="theme-color" content="#0b0a08" />
    <script src="/theme.js"></script>
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="MotionStudio" />
    <meta property="og:url" content="${ORIGIN}${path}" />
    <meta property="og:title" content="${escape(title)}" />
    <meta property="og:description" content="${escape(description)}" />
    <meta property="og:image" content="${ORIGIN}${picture}" />
    <meta name="twitter:card" content="summary_large_image" />
    <style>
${faces}
${STYLE}
    </style>
  </head>
  <body>
    <header class="wrap bar">
      <a class="brand" href="/"><img src="/favicon.svg" width="32" height="32" alt="" />MotionStudio</a>
      <a class="all" href="/templates">Templates</a>
      <a class="open" href="/">Open the editor</a>
    </header>
    <main class="wrap">
${body}
    </main>
    <footer>
      <div class="wrap">
        <div>
          <a class="brand" href="/"><img src="/favicon.svg" width="32" height="32" alt="" />MotionStudio</a>
          <p>Make videos and animations in your browser, and save them without a watermark.</p>
        </div>
${[MAKERS.slice(0, Math.ceil(MAKERS.length / 2)), MAKERS.slice(Math.ceil(MAKERS.length / 2))].map((makers, index) => `        <nav aria-label="${index ? 'More to make' : 'What to make'}">
          <h2>${index ? 'More to make' : 'What to make'}</h2>
          <ul class="links">
${makers.filter(({ slug }) => path !== `/make/${slug}`).map(({ slug, name }) => `            <li><a href="/make/${slug}">${escape(name)}</a></li>`).join('\n')}
          </ul>
        </nav>`).join('\n')}
        <nav aria-label="MotionStudio">
          <h2>MotionStudio</h2>
          <ul class="links">
            <li><a href="/">Open the editor</a></li>
            <li><a href="/templates">All templates</a></li>
            <li><a href="/privacy">Privacy policy</a></li>
            <li><a href="/terms">Terms of service</a></li>
          </ul>
        </nav>
      </div>
    </footer>
  </body>
</html>
`
}

function card(template: ProjectTemplate): string {
  const { width, height } = posterSize(template)
  return `<li style="--ratio:${Math.round((width / height) * 1000) / 1000}"><a class="card" href="/template/${template.id}"><span><img src="${posterPath(template.id)}" width="${width}" height="${height}" alt="" loading="lazy" decoding="async" /></span><b>${escape(template.name)}</b><small>${escape(template.description)}</small></a></li>`
}

function makerPage(maker: Maker, fonts: PageFonts): string {
  const templates = maker.templates.map((id) => {
    const template = TEMPLATES.find((item) => item.id === id)
    if (!template) throw new Error(`/make/${maker.slug} shows “${id}”, which is not a template`)
    return template
  })
  const [first] = templates
  const { width, height } = posterSize(first)
  return shell({
    path: `/make/${maker.slug}`, title: maker.title, description: maker.description, picture: posterPath(first.id), fonts,
    body: `      <div class="hero split">
        <div>
          <h1>${escape(maker.heading)}</h1>
          <p class="lead">${escape(maker.intro)}</p>
          <a class="go" href="/template/${first.id}">Start with ${escape(first.name)}</a>
        </div>
        <a class="shot" href="/template/${first.id}"><img src="${posterPath(first.id)}" width="${width}" height="${height}" alt="The ${escape(first.name)} template" /></a>
      </div>
      <section>
        <h2>Templates to start from</h2>
        <ul class="grid six">
          ${templates.map(card).join('\n          ')}
        </ul>
      </section>
      <section>
        <h2>How to make it</h2>
        <ol class="steps">
${maker.steps.map((step) => `          <li><h3>${escape(step.title)}</h3><p>${escape(step.text)}</p></li>`).join('\n')}
        </ol>
      </section>
      <section>
        <h2>Good to know</h2>
        <dl>
${maker.questions.map(({ ask, answer }) => `          <div><dt>${escape(ask)}</dt><dd>${escape(answer)}</dd></div>`).join('\n')}
        </dl>
      </section>`,
  })
}

function templatesPage(fonts: PageFonts): string {
  const count = TEMPLATES.length
  return shell({
    path: '/templates', picture: '/share.jpg', fonts,
    title: `${count} free video templates, no watermark · MotionStudio`,
    description: `${count} free video templates for birthdays, shops, logos, TikTok and more. Add your photos, change the words and save the video with no watermark.`,
    body: `      <div class="hero">
        <div>
          <h1>${count} video templates, free to use</h1>
          <p class="lead">Choose one, add your own photos and words, and save the video without a watermark.</p>
        </div>
      </div>
      <nav class="kinds" aria-label="Kinds of template"><ul class="links">${TEMPLATE_CATEGORIES.map(({ id, label }) => `<li><a href="#${id}">${escape(label)}</a></li>`).join('')}</ul></nav>
${TEMPLATE_CATEGORIES.map(({ id, label }) => `      <section id="${id}">
        <h2>${escape(label)}</h2>
        <ul class="rows">
          ${TEMPLATES.filter(({ category }) => category === id).map(card).join('\n          ')}
        </ul>
      </section>`).join('\n')}`,
  })
}

/** Every page of the website that is not the app itself, by file name. `app` is the finished index.html. */
export function sitePages(app: string, fonts: PageFonts = {}): Map<string, string> {
  const pages = new Map<string, string>()
  for (const template of TEMPLATES) pages.set(`template/${template.id}.html`, templatePage(app, template))
  for (const maker of MAKERS) pages.set(`make/${maker.slug}.html`, makerPage(maker, fonts))
  pages.set('templates.html', templatesPage(fonts))
  // For scripts/make-posters.mjs.
  pages.set('template/frames.json', JSON.stringify(Object.fromEntries(TEMPLATES.map(({ id, posterFrame }) => [id, posterFrame]))))
  const addresses = ['/', '/templates', ...MAKERS.map(({ slug }) => `/make/${slug}`), ...TEMPLATES.map(({ id }) => `/template/${id}`), '/privacy', '/terms']
  pages.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${addresses.map((path) => `  <url><loc>${ORIGIN}${path}</loc></url>`).join('\n')}\n</urlset>\n`)
  return pages
}

