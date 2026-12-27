import { useEffect, useRef, useState } from 'react'
import { clipEndFrame } from '../engine/audio-operations'
import type { Project } from '../engine/types'
import { useEditorStore } from '../stores/editor-store'
import { selectActiveScene, useProjectStore } from '../stores/project-store'
import { useSelectionStore } from '../stores/selection-store'
import { askOpenRouter } from './cloud'
import type { Edit } from './contract'
import { contextFor, previewEdits } from './edits'
import type { Scope } from './edits'
import { localPlan } from './local'

interface Proposal {
  scope: Scope
  revision: number
  choices: Edit[]
  enabled: Edit[]
  start: number
  still: number
}

interface Line { user?: boolean; text: string }
const conversations = new Map<string, Line[]>()

function display(plan: Proposal, after: boolean, reset = true) {
  const { scope, enabled, still } = plan
  const { scene: draft } = previewEdits(scope, enabled)
  const editor = useEditorStore.getState()
  editor.setPlaying(false)
  if (reset) editor.setFrame(still, scope.scene.durationFrames)
  useEditorStore.setState({ motionPreview: { original: scope.scene, draft, after } })
}

export function useAssistant() {
  const project = useProjectStore(state => state.project)
  const scene = useProjectStore(selectActiveScene)
  const revision = useProjectStore(state => state.revision)
  const ids = useSelectionStore(state => state.selectedIds)
  const audio = useSelectionStore(state => state.selectedAudioId)
  const clip = scene.audio.find(item => item.id === audio)
  const layers = scene.layers.filter(layer => ids.includes(layer.id))
  const comparison = useEditorStore(state => state.motionPreview)
  const playing = useEditorStore(state => state.isPlaying)
  const [lines, setLines] = useState<Line[]>(() => conversations.get(project.id) ?? [])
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
    append({ text: 'Request cancelled.' })
  }

  async function send(text: string, cloud: boolean, includeText = false) {
    if (!text || proposal || pending.current) return
    const frame = useEditorStore.getState().currentFrame
    const scope = { project, scene, ids, audio, frame }
    if (cloud && ids.length > 24) {
      append({ text: 'Choose up to 24 layers for a cloud request.' })
      return
    }
    const controller = new AbortController()
    pending.current = controller
    append({ user: true, text })
    setBusy(true)
    try {
      const plan = cloud ? await askOpenRouter({ prompt: text, context: contextFor(scope, includeText) }, controller.signal) : localPlan(text, scope)
      if (controller.signal.aborted) return
      const current = useSelectionStore.getState()
      const store = useProjectStore.getState()
      if (store.revision !== revision || selectActiveScene(store) !== scene || current.selectedAudioId !== audio || current.selectedIds.join() !== ids.join()) {
        append({ text: 'Your selection or project changed. Send the request again to use the latest version.' })
        return
      }
      if (!plan.edits.length) {
        append({ text: plan.message || 'Try a more specific request.' })
        return
      }
      const { used } = previewEdits(scope, plan.edits)
      if (!used.length) {
        append({ text: !layers.length && !clip ? 'Select a layer or audio clip first. You can also change the scene background.' :
          'No changes to preview. Check that the selection is visible, unlocked and supports this edit, or try a different value.' })
        return
      }
      const anchor = layers.find(l => l.visible && !l.locked)
      const start = clip?.startFrame ?? anchor?.inFrame ?? frame
      const end = Math.min(scene.durationFrames, clip ? clipEndFrame(clip, project.fps) : anchor?.outFrame ?? scene.durationFrames)
      const motion = used.some(edit => edit.action === 'motion')
      const still = motion ? Math.min(end - 1, start + project.fps) : frame < start || frame >= end ? start : frame
      const next = { scope, revision, choices: used, enabled: used, start, still }
      // A model can describe an edit in the past tense before the user has accepted anything.
      // Derive the review status from the actual draft, never from the model's prose.
      append({ text: used.length < plan.edits.length
        ? 'Preview only. Incompatible and unchanged settings are omitted.'
        : 'Preview only. Choose Apply to update your timeline.' })
      setProposal(next)
      display(next, true)
    } catch (error) {
      if (!controller.signal.aborted) append({ text: error instanceof Error && error.name === 'Error' ? error.message : 'Cloud editing is unavailable. Retry or use Local.' })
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
    if (!stale) editor.setFrame(accepted ? proposal.still : proposal.scope.frame, scene.durationFrames)
    append({ text: accepted ? 'Applied to the timeline.' : stale ? 'The project or selection changed. Please try again.' : 'Draft discarded.' })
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
    else editor.showPart(proposal.start, Math.min(scene.durationFrames, proposal.start + project.fps * 4), proposal.still)
  }

  return {
    lines, send, cancel, busy, proposal, stale, finish, toggle, play, playing, layers, clip, after: comparison?.after,
    compare: (after: boolean) => proposal && display(proposal, after),
    clear: () => { conversations.delete(project.id); setLines([]) },
    undo: canUndo ? () => {
      if (useProjectStore.getState().past.at(-1) === undoBase) useProjectStore.getState().undo()
      setUndoBase(null)
      append({ text: 'Undone. The original is restored.' })
    } : null,
  }
}
