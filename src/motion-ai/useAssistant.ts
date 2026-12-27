import { useEffect, useRef, useState } from 'react'
import { clipEndFrame } from '../engine/audio-operations'
import type { Project } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { askOpenRouter } from './cloud'
import { accepts, blocked, coach, firstStep, question } from './coach'
import type { Edit, Plan } from './contract'
import { contextFor, describe, previewEdits, previewFrame } from './edits'
import type { Scope } from './edits'
import { localPlan } from './local'
import { requestedParts, splitIssue } from './split'
import { aim, meant, moment, scopeFor } from './timeline'

interface Proposal {
  scope: Scope
  revision: number
  choices: Edit[]
  enabled: Edit[]
  start: number
  end: number
  still: number
  /** What it says about the preview. */
  words: string
}

interface Line {
  user?: boolean
  text: string
  /** The same without the names of files and layers, which stay on this device. */
  said?: string
  split?: { sceneId: string; count?: number }
  offer?: { edits: Edit[]; target: string; revision: number }
}
const conversations = new Map<string, Line[]>()

function display(plan: Proposal, after: boolean, reset = true) {
  const { scope, enabled, still } = plan
  const { scene: draft } = previewEdits(scope, enabled)
  const editor = useEditorStore.getState()
  editor.setPlaying(false)
  if (reset) editor.setFrame(still, (after ? draft : scope.scene).durationFrames)
  useEditorStore.setState({ motionPreview: { original: scope.scene, draft, after } })
}

const claims = /\b(?:I|it)(?:’ve|'ve| have| has|’s|'s| is)?\s+(?:just |now |been )*(?:applied|updated|changed|edited|replaced|added|removed|cut|made|split|trimmed)\b|\b(?:all )?done\b/i

export function useAssistant() {
  const project = useProjectStore(state => state.project)
  const scene = useProjectStore(selectActiveScene)
  const revision = useProjectStore(state => state.revision)
  const ids = useSelectionStore(state => state.selectedIds)
  const audio = useSelectionStore(state => state.selectedAudioId)
  const clip = scene.audio.find(item => item.id === audio)
  const layers = scene.layers.filter(layer => ids.includes(layer.id))
  const selection = JSON.stringify([scene.id, audio, ids])
  const comparison = useEditorStore(state => state.motionPreview)
  const playing = useEditorStore(state => state.isPlaying)
  const [lines, setLines] = useState<Line[]>(() => conversations.get(project.id) ?? [])
  const followUp = lines.at(-1)?.split
  const pendingSplit = followUp?.sceneId === scene.id ? followUp : undefined
  const last = lines.at(-1)?.offer
  const offer = last?.target === selection && last.revision === revision ? last.edits : null
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [undoBase, setUndoBase] = useState<Project | null>(null)
  const canUndo = useProjectStore(state => !!undoBase && state.past.at(-1) === undoBase)
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const stale = !!proposal && (!comparison || proposal.scope.scene !== scene || revision !== proposal.revision ||
    proposal.scope.audio !== audio || proposal.scope.ids.join() !== ids.join())

  useEffect(() => {
    if (stale && comparison) useEditorStore.setState({ motionPreview: null, isPlaying: false, playPart: null })
  }, [stale, comparison])

  useEffect(() => () => {
    pending.current?.abort()
    const { motionPreview, setPlaying } = useEditorStore.getState()
    if (motionPreview) {
      setPlaying(false)
      useEditorStore.setState({ motionPreview: null })
    }
  }, [])

  function append(...items: Line[]) {
    const next = [...(conversations.get(project.id) ?? []), ...items].slice(-24)
    conversations.set(project.id, next)
    if (conversations.size > 12) conversations.delete(conversations.keys().next().value!)
    setLines(next)
  }

  function cancel() {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
    append({ text: 'I stopped that request. Nothing in your project changed.' })
  }

  function choose(value: string) {
    if (proposal || pending.current) return
    const editor = useEditorStore.getState()
    const selection = useSelectionStore.getState()
    const sound = scene.audio.find(c => value === 'audio-' + c.id)
    const layer = scene.layers.find(l => value === 'layer-' + l.id)
    editor.setPlaying(false)
    editor.setTool('select')
    if (sound) selection.selectAudio(sound.id)
    else if (layer) selection.setSelection([layer.id])
    else selection.clearSelection()
    if (sound || layer) editor.setFrame(sound?.startFrame ?? previewFrame(layer!, { project, scene, frame: editor.currentFrame }), scene.durationFrames)
  }

  async function send(text: string, useModel: boolean, includeText = false) {
    if (!text || proposal || pending.current) return
    const frame = useEditorStore.getState().currentFrame
    const scope = { project, scene, ids, audio, frame }
    const controller = new AbortController()
    pending.current = controller
    // Taken before this message is added. What was said last is what "a bit more" refers to.
    const history = (conversations.get(project.id) ?? []).slice(-6).map((line) => ({ from: line.user ? 'user' as const : 'assistant' as const, text: (line.said ?? line.text).slice(0, 300) }))
    append({ user: true, text })
    setBusy(true)
    // Nobody has to select first: "make the title bigger" is clear enough.
    const target = meant(scope, text)
    const about = target ? scopeFor(scope, { target }) : scope
    try {
      let plan: Plan
      const acceptedOffer = offer && accepts.test(text)
      const resume = pendingSplit && /^(?:it(?:’s|'s| is) selected|selected|done|select any time ranges?|you (?:choose|decide)|evenly|yes|go ahead)[.!? ]*$/i.test(text)
      const count = requestedParts(text, !!pendingSplit) ?? (resume ? pendingSplit.count ?? 2 : undefined)
      if (count !== undefined) {
        plan = { message: 'I’ll space the cuts evenly and keep the whole video.', edits: [{ action: 'split', value: String(count) }] }
      } else if (/^(?:(?:can you |please )?(?:split|cut|divide)(?: (?:this|my|the|it|selected|video|clip|up|into|parts|clips))*|how (?:do i|can i|to) split (?:a |the )?video)[.!? ]*$/i.test(text.trim())) {
        append({ text: 'Sure! How many clips would you like? Say a number, or “you decide” and I’ll cut it in half.', split: { sceneId: scene.id } })
        return
      } else if (acceptedOffer) {
        plan = { message: '', edits: offer }
      } else if (accepts.test(text) || /^(hi|hello|hey|help|help me|where do i start|what can you do|i.m new|another idea|something else|try something different|you decide|it is selected)[.!? ]*$/i.test(text)) {
        plan = coach(about, text)
      } else if (useModel && ids.length <= 24) {
        try {
          plan = await askOpenRouter({ prompt: text, history, context: contextFor(scope, includeText) }, controller.signal)
        } catch (error) {
          if (controller.signal.aborted) return
          plan = localPlan(text, about)
          if (!plan.edits.length && !question.test(text)) {
            append({ text: error instanceof Error && error.name === 'Error' ? error.message :
              'I can’t think that one through without the internet. I can still follow short requests, like “make it brighter” or “add a title”.' })
            return
          }
        }
      } else {
        plan = localPlan(text, about)
      }
      if (controller.signal.aborted) return
      plan = { ...plan, edits: aim(plan.edits, target) }
      const current = useSelectionStore.getState()
      const store = useProjectStore.getState()
      if (store.revision !== revision || selectActiveScene(store) !== scene || current.selectedAudioId !== audio || current.selectedIds.join() !== ids.join()) {
        append({ text: 'You changed something while I was thinking. Ask me again and I’ll use the latest version.' })
        return
      }
      if (!plan.edits.length) {
        append({ text: plan.message || firstStep(scope) })
        return
      }
      const split = plan.edits.find(edit => edit.action === 'split')
      if (split) {
        const count = Number(split.value)
        const issue = splitIssue(scopeFor(scope, split), count)
        if (issue) {
          append({ text: issue, split: { sceneId: scene.id, count: count >= 2 && count <= 12 ? count : undefined } })
          return
        }
      }
      let { used, scene: draft } = previewEdits(scope, plan.edits)
      if (!used.length && !blocked(about)) {
        // The idea would change nothing. A different one helps more than saying so.
        const other = coach(about, text)
        const edits = aim(other.edits, target)
        const tried = previewEdits(scope, edits)
        if (tried.used.length) {
          plan = { ...other, edits };
          ({ used, scene: draft } = tried)
        }
      }
      if (!used.length) {
        const reason = blocked(about) ?? (scene.layers.length + scene.audio.length === 0
          ? firstStep(scope) : 'It’s already like that, so nothing would change. What still feels wrong to you?')
        append({ text: reason })
        return
      }
      if (!acceptedOffer && (plan.suggest || question.test(text))) {
        append({ text: !plan.message || claims.test(plan.message)
          ? 'Here’s one idea to try. ' + used.map((edit) => describe(edit, scope)).join(' · ') : plan.message,
        said: !plan.message || claims.test(plan.message) ? used.map((edit) => describe(edit)).join(' · ') : plan.message, offer: { target: selection, revision, edits: used } })
        return
      }
      const touched = used.flatMap((edit) => scopeFor(scope, edit).ids)
      const anchor = scene.layers.find(l => (touched.length ? touched : ids).includes(l.id) && l.visible && !l.locked)
      const change = moment(scope, used, draft)
      const start = clip?.startFrame ?? anchor?.inFrame ?? frame
      const end = Math.min(scene.durationFrames, clip ? clipEndFrame(clip, project.fps) : anchor?.outFrame ?? scene.durationFrames)
      const motion = used.some(edit => edit.action === 'motion')
      const still = motion ? Math.min(end - 1, start + project.fps)
        : anchor && used.every(e => !['position', 'opacity', 'volume'].includes(e.action)) ? previewFrame(anchor, scope)
        : frame < start || frame >= end ? start : frame
      // Its own words, unless they claim that the change is already made.
      const words = plan.message && !claims.test(plan.message) ? plan.message : 'Here’s how that would look.'
      const next = { words, scope, revision, choices: used, enabled: used, end: draft.durationFrames, start: change?.start ?? start, still: change?.still ?? still }
      append({ text: words, said: words + ' Proposed: ' + used.map((edit) => describe(edit)).join(' · ') })
      setProposal(next)
      display(next, true)
    } catch {
      if (!controller.signal.aborted) append({ text: 'That one didn’t work, and your project is unchanged. Try asking for one change at a time.' })
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  function finish(apply: boolean) {
    if (!proposal) return
    const editor = useEditorStore.getState()
    editor.setPlaying(false)
    useEditorStore.setState({ motionPreview: null })
    const accepted = apply && !stale && comparison && proposal.enabled.length &&
      useProjectStore.getState().acceptDraft(scene, comparison.draft, proposal.revision)
    if (accepted) setUndoBase(project)
    if (!stale) editor.setFrame(accepted ? proposal.still : proposal.scope.frame, (accepted ? comparison.draft : scene).durationFrames)
    const split = proposal.enabled.find(edit => edit.action === 'split')
    append({ text: accepted && split ? 'You now have ' + split.value + ' clips. Want to remove one? Tap it and say “remove this”.' : accepted ? 'Done, it’s in your project. You can still take it back below. What’s next?' : stale ? 'You moved on to something else, so I left it as it was.' : 'No problem, I kept the original. Tell me what felt wrong and I’ll try another way.' })
    setProposal(null)
  }

  function toggle(edit: Edit) {
    if (!proposal) return
    const next = { ...proposal, enabled: proposal.choices.filter(item => proposal.enabled.includes(item) !== (item === edit)) }
    setProposal(next)
    display(next, !!next.enabled.length)
  }

  function play() {
    if (!proposal) return
    const editor = useEditorStore.getState()
    if (editor.isPlaying) editor.setPlaying(false)
    else editor.showPart(proposal.start, Math.min(comparison?.after ? comparison.draft.durationFrames : scene.durationFrames, proposal.start + project.fps * 4), proposal.still)
  }

  return {
    lines, offer, scene, choose, send, cancel, busy, proposal, stale, finish, toggle, play, playing, layers, clip, after: comparison?.after,
    compare: (after: boolean) => proposal && display(proposal, after),
    clear: () => { conversations.delete(project.id); setLines([]) },
    undo: canUndo ? () => {
      if (useProjectStore.getState().past.at(-1) === undoBase) useProjectStore.getState().undo()
      setUndoBase(null)
      append({ text: 'Undone. The original is restored.' })
    } : null,
  }
}
