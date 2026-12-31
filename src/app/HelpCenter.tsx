import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, CheckCircle2, ChevronDown, Flag, Search, X } from 'lucide-react'
import { ReportDialog } from '../components/layout/ReportDialog'
import { Logo } from '../components/ui/Logo'
import { ThemeToggle } from '../components/ui/ThemeSwitch'
import { useSheetFocus } from '../hooks/useSheetFocus'
import { getPublicOrigin } from '../services/desktop'
import { guides, topics } from './help-guides'
import styles from './HelpCenter.module.css'

/** Standalone visits show the same guides without restoring the editor. */
export function HelpCenter({ standalone = false }: { standalone?: boolean }) {
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('All topics')
  const [article, setArticle] = useState('')
  const [reporting, setReporting] = useState(false)
  const [sent, setSent] = useState(false)
  const page = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const report = useRef<HTMLButtonElement>(null)
  useSheetFocus(page, true, { trap: !standalone })
  useEffect(() => {
    const previous = document.title
    document.title = 'Help Center · MotionStudio'
    return () => { document.title = previous }
  }, [])

  const tokens = query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const keywords = tokens.filter(word => !/^(?:how|to|can|do|i|my|a|an|the|on|in|is|it|where|what|does|please|you|of|for|with)$/.test(word))
  const words = keywords.length ? keywords : tokens
  const results = guides.filter(guide => {
    if (topic !== 'All topics' && topic !== guide.topic) return false
    const content = [guide.title, guide.topic, guide.keywords, ...guide.steps].join(' ').toLowerCase()
    return words.every(word => content.includes(word))
  })
  const close = () => standalone ? location.assign('/') : history.back()
  const reset = () => {
    setQuery('')
    setTopic('All topics')
    setArticle('')
    search.current?.focus()
  }
  const openReport = () => {
    setSent(false)
    setReporting(true)
  }

  return <>
    <div ref={page} className={styles.page} data-testid="help-center" tabIndex={-1}
      role={standalone ? 'main' : 'dialog'} aria-modal={!standalone || undefined} aria-label="Help Center"
      inert={reporting} onKeyDown={event => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          if (query) reset()
          else if (article) setArticle('')
          else close()
        }
      }}>
      <header className={styles.bar}>
        <button type="button" onClick={close} className={styles.back} data-testid="help-back">
          <ArrowLeft size={17} />{standalone ? 'Open editor' : 'Back'}
        </button>
        <div className={styles.brand}><Logo size={25} /> MotionStudio</div>
        <ThemeToggle />
        <button type="button" ref={report} className={styles.report} onClick={openReport} data-testid="help-report">
          <Flag size={15} />Report a problem
        </button>
      </header>
      <div className={styles.content}>
        {sent && <p className={styles.sent} role="status"><CheckCircle2 size={18} />Thank you. Your report was sent.</p>}
        <section className={styles.intro}>
          <div className={styles.label}><BookOpen size={17} /> Help Center</div>
          <h1>How can we help?</h1>
          <div className={styles.search}>
            <Search size={21} />
            <input ref={search} aria-label="Search help" placeholder="Search for a tool or a task" value={query}
              onChange={event => { setQuery(event.target.value); setArticle(''); setTopic('All topics') }} />
            {query && <button type="button" aria-label="Clear search" onClick={reset}><X size={18} /></button>}
          </div>
        </section>
        <nav aria-label="Help topics" className={styles.filters}>
          {['All topics', ...topics].map(item => <button key={item} type="button" aria-pressed={topic === item}
            onClick={() => { setTopic(item); setArticle('') }}>{item}</button>)}
        </nav>
        <h2 aria-live="polite">{words.length ? results.length + (results.length === 1 ? ' result' : ' results') : topic === 'All topics' ? 'Common questions' : topic}</h2>
        <div className={styles.questions}>
          {results.map(guide => {
            const open = article === guide.title
            const id = 'answer-' + guides.indexOf(guide)
            return <section key={guide.title}>
              <h3><button type="button" aria-expanded={open} aria-controls={id} onClick={() => setArticle(open ? '' : guide.title)}>
                {guide.title}<ChevronDown size={18} />
              </button></h3>
              <ol hidden={!open} id={id}>
                {guide.steps.map(step => <li key={step}>{step}</li>)}
              </ol>
            </section>
          })}
          {!results.length && <div className={styles.empty}>
            <p>Try a shorter search like “split” or “save”.</p>
            <button type="button" onClick={reset}>Browse all guides</button>
          </div>}
        </div>
        <section className={styles.contact} aria-labelledby="help-contact">
          <div>
            <h2 id="help-contact">Still stuck?</h2>
            <p>Write to the makers from here. You see exactly what is sent, and you don’t need an account. Your email address is not included, so there is no reply.</p>
          </div>
          <button type="button" onClick={openReport} data-testid="help-contact-report"><Flag size={16} />Report a problem</button>
        </section>
        <footer className={styles.footer}>
          <a href={`${getPublicOrigin()}/privacy.html`} target="_blank" rel="noreferrer">Privacy policy</a>
          <a href={`${getPublicOrigin()}/terms.html`} target="_blank" rel="noreferrer">Terms of service</a>
        </footer>
      </div>
    </div>
    {reporting && <ReportDialog onClose={() => {
      setReporting(false)
      requestAnimationFrame(() => report.current?.focus({ preventScroll: true }))
    }} onSent={() => { setSent(true); page.current?.scrollTo(0, 0) }} />}
  </>
}
