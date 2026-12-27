import { z } from 'zod'

// No project JSON, asset URLs, filenames or arbitrary patches cross the API boundary.
export const actions = ['text', 'font', 'style', 'size', 'colour', 'opacity', 'position', 'motion', 'look', 'volume', 'background', 'split',
  'title', 'timing', 'cut', 'trimStart', 'trimEnd', 'remove', 'speed', 'closeGaps', 'transition', 'fill', 'soundFade'] as const
export const responseSchema = z.strictObject({
  message: z.string(),
  suggest: z.boolean().optional(),
  /** `target` is a label such as v1, a group such as videos, or new for a title made in the same plan. Without it, the selection. */
  edits: z.array(z.strictObject({ action: z.enum(actions), value: z.string(), target: z.string().optional() })),
})
/** What the model has to answer. Strict output needs every field, so "the selection" is an empty target. */
export const modelSchema = z.strictObject({
  message: z.string(),
  suggest: z.boolean(),
  edits: z.array(z.strictObject({ action: z.enum(actions), value: z.string(), target: z.string() })),
})
export type Plan = z.infer<typeof responseSchema>
export type Edit = Plan['edits'][number]

/** One thing on the timeline, in seconds. */
const itemSchema = z.strictObject({
  id: z.string().regex(/^[vptsa]\d{1,4}$/), start: z.number(), end: z.number(),
  selected: z.boolean().optional(), locked: z.boolean().optional(), hidden: z.boolean().optional(), clip: z.boolean().optional(),
  speed: z.number().optional(), volume: z.number().optional(), sound: z.boolean().optional(),
  size: z.number().optional(), colour: z.string().max(9).optional(),
})

export const requestSchema = z.strictObject({
  prompt: z.string().trim().min(1).max(600),
  /** The last few messages, so "a bit more" makes sense. */
  history: z.array(z.strictObject({ from: z.enum(['user', 'assistant']), text: z.string().max(300) })).max(6).optional(),
  context: z.strictObject({
    width: z.number().positive(), height: z.number().positive(), fps: z.number().positive(),
    frame: z.number().nonnegative(), frames: z.number().positive(),
    background: z.string().regex(/^#[a-f0-9]{6,8}$/i).optional(),
    wording: z.string().max(500).optional(),
    items: z.array(itemSchema).max(40).optional(), playhead: z.number().nonnegative().optional(), gaps: z.number().int().nonnegative().optional(),
    layers: z.number().int().nonnegative(), audio: z.number().int().nonnegative(),
    selected: z.array(z.strictObject({
      type: z.enum(['text', 'image', 'video', 'shape', 'rectangle', 'circle', 'audio']),
      fill: z.string().regex(/^#[a-f0-9]{6,8}$/i).optional(),
      durationFrames: z.number().int().positive().optional(),
      visible: z.boolean().optional(), animated: z.boolean().optional(),
      locked: z.boolean(), size: z.number().optional(), opacity: z.number().optional(), volume: z.number().optional(),
    })).max(24),
  }),
})
export type RequestData = z.infer<typeof requestSchema>

export function readPlan(value: unknown): Plan {
  const { edits, ...rest } = responseSchema.parse(value)
  const seen = new Set<string>()
  const plan: Plan = { ...rest, edits: edits.map(({ target, ...edit }): Edit => (target ? { ...edit, target } : edit)).filter(({ action, value: wanted, target }) => {
    // Several parts can be cut out of one clip, and several titles added.
    const key = [action, target, action === 'cut' || action === 'title' ? wanted : ''].join()
    return !seen.has(key) && seen.add(key)
  }) }
  if (plan.message.length > 900 || plan.edits.length > 24 ||
      plan.edits.some(edit => !edit.value.trim() || edit.value.length > 500)) throw Error('Invalid edit plan')
  return plan
}
