import { z } from 'zod'

// No project JSON, asset URLs, filenames or arbitrary patches cross the API boundary.
export const actions = ['text', 'font', 'style', 'size', 'colour', 'opacity', 'position', 'motion', 'look', 'volume', 'background'] as const
export const responseSchema = z.strictObject({
  message: z.string(),
  edits: z.array(z.strictObject({ action: z.enum(actions), value: z.string() })),
})
export type Plan = z.infer<typeof responseSchema>
export type Edit = Plan['edits'][number]

export const requestSchema = z.strictObject({
  prompt: z.string().trim().min(1).max(600),
  context: z.strictObject({
    width: z.number().positive(), height: z.number().positive(), fps: z.number().positive(),
    frame: z.number().nonnegative(), frames: z.number().positive(),
    background: z.string().regex(/^#[a-f0-9]{6,8}$/i).optional(),
    wording: z.string().max(500).optional(),
    layers: z.number().int().nonnegative(), audio: z.number().int().nonnegative(),
    selected: z.array(z.strictObject({
      type: z.enum(['text', 'image', 'video', 'shape', 'rectangle', 'circle', 'audio']),
      fill: z.string().regex(/^#[a-f0-9]{6,8}$/i).optional(),
      visible: z.boolean().optional(), animated: z.boolean().optional(),
      locked: z.boolean(), size: z.number().optional(), opacity: z.number().optional(), volume: z.number().optional(),
    })).max(24),
  }),
})
export type RequestData = z.infer<typeof requestSchema>

export function readPlan(value: unknown): Plan {
  const plan = responseSchema.parse(value)
  if (plan.message.length > 900 || plan.edits.length > 10 ||
      plan.edits.some(edit => !edit.value.trim() || edit.value.length > 500) ||
      new Set(plan.edits.map(edit => edit.action)).size !== plan.edits.length) throw Error('Invalid edit plan')
  return plan
}
