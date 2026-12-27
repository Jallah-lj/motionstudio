import { ArrowUp, AudioLines, Check, ChevronRight, Cloud, Crosshair, Layers, Monitor, Pause, Play, Sparkles, Undo2, WandSparkles, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PanelResizer } from '../components/ui/PanelResizer'
import { useEditorStore } from '../stores/editor-store'
import { useAuthStore } from '../stores/auth-store'
import { getDesktop } from '../services/desktop'
import { isLocalServer } from './cloud'
import { describe } from './edits'
import { useAssistant } from './useAssistant'
import s from './MotionPanel.module.css'

function suggestions(type?: string) {
  switch (type) {
    case 'audio': return ['Set volume to 25%', 'Set volume to 100%']
    case 'text': return ['Make it elegant, gold and larger', 'Animate with a gentle rise']
    case 'image': case 'video': return ['Give it a cinematic look', 'Try golden hour']
    case undefined: return ['Make the background navy', 'How do I animate a title?']
    default: return ['Make it gold and center it', 'Fade in smoothly']
  }
}

export function MotionPanel() {
  const ai = useAssistant()
  const { proposal, clip, layers } = ai
  const toggleMotion = useEditorStore(state => state.toggleMotion)
  const auth = useAuthStore(state => state.status)
  const [cloud, setCloud] = useState(false)
  const [shared, setShared] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const drag = useRef(0)
  const type = clip ? 'audio' : layers.at(-1)?.type
  const selection = clip?.name ?? (layers.length > 1 ? layers.length + ' layers' : layers[0]?.name ?? 'Current scene')
  const singleText = layers.length === 1 && layers[0].type === 'text' && !layers[0].captions ? layers[0] : null
  const includeText = cloud && !!singleText && singleText.id === shared
  const needsLogin = cloud && !isLocalServer() && auth !== 'signed-in'
  const send = (text: string) => {
    if (needsLogin) {
      useAuthStore.getState().openAuthDialog()
      return
    }
    setInput('')
    setShared(null)
    void ai.send(text.trim(), cloud, includeText)
  }
  useEffect(() => {
    const node = scroller.current
    if (node) node.scrollTop = ai.lines.length && !proposal?.scope ? node.scrollHeight : 0
  }, [ai.lines, ai.busy, proposal?.scope])
  function close() {
    if (proposal) ai.finish(false)
    toggleMotion()
    document.querySelector<HTMLButtonElement>('[data-testid=motion-toggle]')?.focus()
  }

  return (
    <aside className={s.panel} aria-label="Motion AI" data-testid="motion-panel" data-open="true" onKeyDown={e => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      if (ai.busy) ai.cancel()
      else if (proposal) ai.finish(false)
      else close()
    }}>
      <div className={s.handle} onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = e.clientY + e.currentTarget.parentElement!.offsetHeight
      }} onPointerMove={e => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          e.currentTarget.closest<HTMLElement>('[data-testid=editor]')?.style.setProperty('--motion-height', (drag.current - e.clientY) + 'px')
      }} />
      <header className={s.head}>
        <Sparkles size={17} /><strong>Motion AI</strong>
        {!!ai.lines.length && !proposal && !ai.busy && <button type="button" onClick={ai.clear}>Clear</button>}
        <button type="button" onClick={close} aria-label="Close Motion AI"><X size={17} /></button>
      </header>
      <div className={s.target} title={selection}>
        {clip ? <AudioLines size={14} /> : <Layers size={14} />}
        <span>{selection}</span>
        <small>{layers.length === 1 && layers[0].locked ? 'Locked' : type ?? 'Scene'}</small>
      </div>
      <div className={s.body} ref={scroller}>
        {!ai.lines.length && <>
          <div className={s.welcome}>
            <h2>What would you <br />like to <em>change?</em></h2>
            <p>{type ? 'Try a direction below or describe your edit.' : 'Select a layer for tailored edits, or start with your scene.'}</p>
          </div>
          <div className={s.ideas}>
            {[...suggestions(type), type ? 'Suggest improvements' : 'Review my scene'].map((item, i) => (
              <button key={item} type="button" onClick={() => send(item)}>
                {i === 2 ? <Crosshair size={15} /> : <WandSparkles size={15} />}
                <span>{item}</span><ChevronRight size={14} />
              </button>
            ))}
          </div>
        </>}
        <div role="log" className={s.thread}>
          {!proposal && ai.lines.map((line, index) => <div key={index} className={line.user ? s.user : s.reply}>
            {!line.user && <Sparkles size={14} />}<span>{line.text}</span>
          </div>)}
          {ai.busy && <div role="status" className={s.reply}><Sparkles size={14} className={s.pulse} />Preparing your edit…</div>}
        </div>
        {proposal && !ai.stale && <section className={s.changes} aria-label="Proposed edits">
          <strong>{proposal.choices.length === 1 ? 'Proposed change' : proposal.enabled.length + ' of ' + proposal.choices.length + ' changes'}</strong>
          {proposal.choices.map(edit => <label key={edit.action}>
            <input type="checkbox" checked={proposal.enabled.includes(edit)} onChange={() => ai.toggle(edit)} />
            <span>{describe(edit)}</span>
            {['colour','background'].includes(edit.action) && <i style={{ background: edit.value }} />}
          </label>)}
          {proposal.enabled.some(edit => edit.action === 'motion') && layers.some(layer => Object.values(layer.animation.tracks).some(keys => keys.length > 0)) && <small>Motion can replace existing keyframes at the start.</small>}
        </section>}
        {proposal && !ai.stale && <p className={s.note}>{ai.lines.at(-1)?.text}</p>}
        {ai.stale && <p role="alert">The selection or scene changed. Discard this draft and try again.</p>}
        {ai.undo && !proposal && <button className={s.undo} type="button" onClick={ai.undo}><Undo2 size={14} /> Undo edit</button>}
      </div>
      {proposal ? <footer className={s.review}>
        <div className={s.switches}>
          <button type="button" aria-pressed={!ai.after} disabled={ai.stale} onClick={() => ai.compare(false)}>Before</button>
          <button type="button" aria-pressed={!!ai.after} disabled={ai.stale || !proposal.enabled.length} onClick={() => ai.compare(true)}>After</button>
          <button type="button" disabled={ai.stale} onClick={ai.play}>{ai.playing ? <><Pause size={13} />Pause</> : <><Play size={13} />Play</>}</button>
        </div>
        <div className={s.actions}>
          <button type="button" onClick={() => ai.finish(false)}>Discard</button>
          <button type="button" className={s.gold} disabled={!proposal.enabled.length || ai.stale} onClick={() => ai.finish(true)} data-testid="motion-apply"><Check size={15} />Apply {proposal.enabled.length || ''}</button>
        </div>
      </footer> : <footer className={s.compose}>
        {cloud && <small>OpenRouter receives this prompt and selection settings. No media or chat history is sent.</small>}
        {cloud && singleText && <label className={s.share}>
          <input type="checkbox" checked={includeText} disabled={ai.busy} onChange={e => setShared(e.target.checked ? singleText.id : null)} />
          Include selected text for this request{singleText.text.length > 500 && ' (first 500 characters)'}
        </label>}
        <form onSubmit={e => { e.preventDefault(); send(input) }}>
          <textarea aria-label="Ask Motion AI" rows={2} placeholder="Describe an edit or ask a question…" maxLength={500} disabled={ai.busy}
            value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (input.trim()) send(input)
              }
            }} />
          <div className={s.controls}>
            <button type="button" disabled={ai.busy} aria-pressed={!cloud} onClick={() => { setCloud(false); setShared(null) }} title="On-device commands"><Monitor size={13} />Local</button>
            {!getDesktop() && <button type="button" disabled={ai.busy} aria-pressed={cloud} onClick={() => setCloud(true)} title="OpenRouter"><Cloud size={14} />Cloud</button>}
            {ai.busy ? <button key="cancel" type="button" onClick={ai.cancel}>Cancel</button> :
              <button key="submit" type="submit" className={s.gold} aria-label={needsLogin ? 'Sign in' : 'Send request'} disabled={!needsLogin && !input.trim()}>
                {needsLogin ? 'Sign in' : <ArrowUp size={17} />}
              </button>}
          </div>
        </form>
      </footer>}
      <PanelResizer size="inspectorWidth" edge="left" label="Resize Motion AI" />
    </aside>
  )
}
