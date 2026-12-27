import { ArrowUp, AudioLines, Check, ChevronDown, ChevronRight, CircleHelp, Film, ImagePlus, Layers, MessageCircle, Palette, Pause, Play, Scissors, Sun, Type, Undo2, Volume2, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PanelResizer } from '../components/ui/PanelResizer'
import { useEditorStore } from '../stores/editor-store'
import { useAuthStore } from '../stores/auth-store'
import { getDesktop } from '../services/desktop'
import { isLocalServer } from './cloud'
import { describe } from './edits'
import { guide } from './coach'
import { sections } from './split'
import { scopeFor } from './timeline'
import { MotionMark } from './MotionMark'
import { useAssistant } from './useAssistant'
import s from './MotionPanel.module.css'

type Idea = { label: string; icon: LucideIcon; run?: () => void }
function ideasFor(type?: string): Idea[] {
  const help = { label: 'What would you suggest?', icon: MessageCircle }
  switch (type) {
    case 'audio': return [{ label: 'Make it quieter', icon: Volume2 }, { label: 'Fade the music out at the end', icon: AudioLines }, help]
    case 'text': return [{ label: 'Make it bigger and bold', icon: Type }, { label: 'Make the words rise gently', icon: ArrowUp }, help]
    case 'video': return [{ label: 'Split into 3 equal clips', icon: Scissors }, { label: 'Add a title', icon: Type }, { label: 'Give it a cinematic look', icon: Film }, help]
    case 'image': return [{ label: 'Give it a cinematic look', icon: Film }, { label: 'Make the colours warmer', icon: Sun }, help]
    default: return [{ label: 'Make it gold and center it', icon: Palette }, { label: 'Fade in smoothly', icon: Play }, help]
  }
}

export function MotionPanel() {
  const ai = useAssistant()
  const { proposal, clip, layers, scene } = ai
  const split = proposal?.enabled.find(edit => edit.action === 'split')
  const pieces = proposal && split ? sections(scopeFor(proposal.scope, split), Number(split.value)) : []
  const toggleMotion = useEditorStore(state => state.toggleMotion)
  const auth = useAuthStore(state => state.status)
  const [shared, setShared] = useState<string | null>(null)
  const [input, setInput] = useState('')
  const [help, setHelp] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const drag = useRef(0)
  const layer = layers.at(-1)
  const type = clip ? 'audio' : layer?.type
  const available = scene.layers.filter(item => item.visible && !item.locked)
  const first = available.find(item => item.type === 'video' || item.type === 'image') ?? available[0]
  const hasItems = scene.layers.length + scene.audio.length > 0
  const selection = clip?.name ?? (layers.length > 1 ? layers.length + ' items' : layer?.name ?? (hasItems ? 'Choose what to edit' : 'Your scene'))
  const chosen = clip ? 'audio-' + clip.id : layers.length > 1 ? 'multiple' : layer ? 'layer-' + layer.id : ''
  const singleText = layers.length === 1 && layer?.type === 'text' && !layer.captions ? layer : null
  const assisted = !getDesktop() && (isLocalServer() || auth === 'signed-in')
  const includeText = assisted && !!singleText && singleText.id === shared
  const send = (text: string, shortcut = false) => {
    if (!text.trim() || ai.busy) return
    if (!shortcut) setInput('')
    setShared(null)
    setHelp(false)
    void ai.send(text.trim(), assisted && !shortcut, !shortcut && includeText)
  }
  useEffect(() => {
    const node = scroller.current
    if (!node) return
    const reply = node.querySelector<HTMLElement>('[role=log] > :last-child')
    node.scrollTop = !help && !proposal?.scope && reply
      ? Math.min(node.scrollHeight, node.scrollTop + reply.getBoundingClientRect().top - node.getBoundingClientRect().top - 6)
      : 0
  }, [ai.lines, ai.busy, proposal?.scope, help, chosen])
  function close() {
    if (proposal) ai.finish(false)
    toggleMotion()
    document.querySelector<HTMLButtonElement>('[data-testid=motion-toggle]')?.focus()
  }
  const addTitle = () => {
    close()
    const editor = useEditorStore.getState()
    editor.setTool('text')
    editor.notify('info', 'Tap the picture where you want your title, then type your words.')
  }
  const ideas: Idea[] = type ? ideasFor(type) : [
    ...(first || scene.audio.length ? [{
      label: first ? 'Start with ' + (first.type === 'text' ? 'the title' : first.type === 'video' ? 'a video' : first.type === 'image' ? 'a photo' : 'a shape') : 'Start with a sound',
      icon: Layers, run: () => ai.choose(first ? 'layer-' + first.id : 'audio-' + scene.audio[0].id),
    }] : []),
    ...(hasItems ? [{ label: 'What would you suggest?', icon: MessageCircle }] : []),
    { label: 'Add a photo or video', icon: ImagePlus, run: () => document.getElementById('image-import-input')?.click() },
    { label: 'Start with a title', icon: Type, run: addTitle },
    { label: 'Make the background navy', icon: Palette },
  ]
  const heading = type === 'text' ? 'Let’s style your title.' : type === 'audio' ? 'Let’s balance the sound.' :
    type === 'video' || type === 'image' ? 'How should it feel?' : type ? 'Let’s give it character.' : hasItems ? 'Where should we start?' : 'Let’s make something.'
  const introduction = type ? 'Tell me what you want in your own words. I’ll do the edit and show you first.' :
    hasItems ? 'Tell me what bothers you, even something like “the start is boring”. I’ll do the editing.' :
    'Add a photo or video, or tell me what your title should say. I’ll take it from there.'

  return (
    <aside className={s.panel} aria-label="Motion AI" data-testid="motion-panel" data-open="true" onKeyDown={e => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      if (help) setHelp(false)
      else if (ai.busy) ai.cancel()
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
        <MotionMark size={30} thinking={ai.busy} /><strong>Motion AI</strong>
        {!!ai.lines.length && !proposal && !ai.busy && <button type="button" onClick={ai.clear}>Clear</button>}
        {!proposal && <button type="button" aria-expanded={help} aria-label="How Motion AI works" onClick={() => setHelp(!help)}><CircleHelp size={17} /></button>}
        <button type="button" onClick={close} aria-label="Close Motion AI"><X size={17} /></button>
      </header>
      <div className={s.target} title={selection}>
        {clip ? <AudioLines size={14} /> : <Layers size={14} />}
        <span>{selection}</span>
        {layer?.locked && <small>Locked</small>}
        {hasItems && !proposal && !ai.busy && <>
          <ChevronDown size={15} />
          <select aria-label="Choose what to edit" value={chosen} onChange={event => {
            setShared(null)
            ai.choose(event.target.value)
          }}>
            <option value="">Whole scene</option>
            {layers.length > 1 && <option value="multiple" disabled>{selection}</option>}
            {scene.layers.map(item => <option value={'layer-' + item.id} key={item.id} disabled={item.locked || !item.visible}>
              {item.name} · {item.type}{item.locked ? ' (locked)' : !item.visible ? ' (hidden)' : ''}
            </option>)}
            {scene.audio.map(item => <option value={'audio-' + item.id} key={item.id}>{item.name} · sound</option>)}
          </select>
        </>}
      </div>
      <div className={s.body} ref={scroller}>
        {help && <section className={s.help}>
          <strong>You don’t need to know how to edit</strong>
          <p>Say it the way you’d say it to a friend: “cut the first 3 seconds”, “the music is too loud”, “this title is hard to read”. I’ll make the change and show you. Nothing is kept until you choose Apply.</p>
          <p>To answer you, I send what you type, our last few messages and the times of your clips to an online AI service. Your photos, videos, sounds and file names stay on this device.</p>
          {auth === 'signed-out' && !getDesktop() && <button type="button" onClick={() => useAuthStore.getState().openAuthDialog()}>Sign in so I can handle bigger requests</button>}
          <button type="button" onClick={() => setHelp(false)}>Got it</button>
        </section>}
        {!ai.lines.length && !help && <div className={s.welcome}>
          <h2>{heading}</h2>
          <p>{introduction}</p>
        </div>}
        <div role="log" className={s.thread}>
          {!help && !proposal && ai.lines.map((line, index) => <div key={index} className={line.user ? s.user : s.reply}>
            {!line.user && <MotionMark size={21} />}<span>{line.text}</span>
          </div>)}
          {ai.busy && <div role="status" className={s.reply}><MotionMark size={22} thinking /><span>Looking at your video…</span></div>}
        </div>
        {ai.offer && !ai.busy && !proposal && !help && <button type="button" className={s.try} onClick={() => send('Show me', true)}><Play size={14} /> Show me</button>}
        {proposal && !ai.stale && <>
          <div className={s.reply}><MotionMark size={21} /><span>{proposal.words}</span></div>
          <div className={s.preview}><strong>{split ? 'Preview only · ' + split.value + ' clips' : 'Preview only'}</strong><span>{guide(proposal.enabled, !!ai.after)}</span></div>
          {!!pieces.length && <div className={s.pieces} aria-label="Clip lengths">
            {pieces.map(({ start, end }, index) => <button type="button" key={start} onClick={() => {
              const editor = useEditorStore.getState()
              editor.setPlaying(false)
              editor.setFrame(start, scene.durationFrames)
            }}>
              <strong>Clip {index + 1}</strong>
              <span>{Number(((end - start) / proposal.scope.project.fps).toFixed(3))} s</span>
            </button>)}
          </div>}
          <section className={s.changes} aria-label="Proposed edits">
            {proposal.choices.map(edit => <label key={edit.action + edit.target + edit.value}>
              <input type="checkbox" checked={proposal.enabled.includes(edit)} onChange={() => ai.toggle(edit)} />
              <span>{describe(edit, proposal.scope)}</span>
              {['colour','background'].includes(edit.action) && <i title={edit.value} style={{ background: edit.value }} />}
            </label>)}
            {proposal.enabled.some(edit => edit.action === 'motion') && layers.some(item => Object.values(item.animation.tracks).some(keys => keys.length > 0)) && <small>This can replace movement you already set at the start.</small>}
          </section>
        </>}
        {ai.stale && <p role="alert">You’ve changed what you’re editing. Choose Discard, then ask me again.</p>}
        {ai.undo && !proposal && !help && <button className={s.undo} type="button" onClick={ai.undo}><Undo2 size={14} /> Undo edit</button>}
        {!ai.busy && !proposal && !help && !ai.offer && <div className={ai.lines.length ? s.follow : s.ideas}>
          {ideas.map(({ label, icon: Icon, run }) =>
            <button key={label} type="button" onClick={run ?? (() => send(label, true))}>
              <Icon size={16} /><span>{label}</span>{!ai.lines.length && <ChevronRight size={14} />}
            </button>)}
        </div>}
      </div>
      {proposal ? <footer className={s.review}>
        <div className={s.switches}>
          <button type="button" aria-pressed={!ai.after} disabled={ai.stale} onClick={() => ai.compare(false)}>Before</button>
          <button type="button" aria-pressed={!!ai.after} disabled={ai.stale || !proposal.enabled.length} onClick={() => ai.compare(true)}>After</button>
          <button type="button" disabled={ai.stale} onClick={ai.play}>{ai.playing ? <><Pause size={13} />Pause</> : <><Play size={13} />Play</>}</button>
        </div>
        <div className={s.actions}>
          <button type="button" onClick={() => ai.finish(false)}>Discard</button>
          <button type="button" className={s.gold} disabled={!proposal.enabled.length || ai.stale} onClick={() => ai.finish(true)} data-testid="motion-apply"><Check size={15} />{split && proposal.enabled.length === 1 ? 'Create ' + split.value + ' clips' : 'Apply changes'}</button>
        </div>
      </footer> : <footer className={s.compose}>
        {assisted && singleText && <label className={s.share}>
          <input type="checkbox" checked={includeText} disabled={ai.busy} onChange={e => setShared(e.target.checked ? singleText.id : null)} />
          Let me read this title’s words{singleText.text.length > 500 && ' (first 500 characters)'}
        </label>}
        <form onSubmit={e => { e.preventDefault(); send(input) }}>
          <textarea aria-label="Ask Motion AI" rows={2} placeholder={ai.offer ? 'Say “yes” or ask for another idea…' : 'Tell me what you’d like to change…'} maxLength={500} disabled={ai.busy}
            value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if (input.trim()) send(input)
              }
            }} />
          <div className={s.controls}>
            <small>You’ll see it before anything changes.</small>
            {ai.busy ? <button key="cancel" type="button" onClick={ai.cancel}>Cancel</button> :
              <button key="submit" type="submit" className={s.gold} aria-label="Send request" disabled={!input.trim()}><ArrowUp size={18} /></button>}
          </div>
        </form>
      </footer>}
      <PanelResizer size="inspectorWidth" edge="left" label="Resize Motion AI" />
    </aside>
  )
}
