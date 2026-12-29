import { z } from 'zod'
import { citationEvidencePartSchema } from '@/modules/assistant/application/agent/evidence/citation-evidence'
import { userReferenceSchema } from '@/modules/assistant/application/references'
import { record } from '@/lib/diagnostics'
import { emptyDraft, type Draft } from '../slices/composer-slice'

// 刷新后允许继续核实未完成的写入。仅在浏览器存储入口校验一次。
const sourceRelationSchema = z.object({
  sourceId: z.string().uuid(),
  versionId: z.string().uuid(),
  name: z.string(),
  currentVersionId: z.string().uuid().nullable(),
  updatedAt: z.string(),
  usedFileVersion: z.literal(true).optional(),
  expectedRelationVersionId: z.string().uuid().nullable().optional(),
})

const toolCallSchema = z.object({
  type: z.literal('tool-call'),
  toolCallId: z.string(),
  toolName: z.string(),
  targetResumeId: z.string().nullable().optional(),
  step: z.number().optional(),
  args: z.unknown(),
  result: z.unknown().optional(),
  state: z.enum(['call', 'awaiting-confirm', 'result', 'error', 'cancelled']),
  undone: z.boolean().optional(),
})

const pendingMessageSchema = z.object({
  id: z.string().uuid(),
  conversationId: z.string().uuid(),
  userId: z.string().uuid(),
  role: z.literal('assistant'),
  replyTo: z.string().uuid().optional(),
  createdAt: z.string(),
  parts: z.array(
    z.union([
      citationEvidencePartSchema,
      userReferenceSchema,
      z.object({
        type: z.literal('source-scope'),
        sources: z.array(sourceRelationSchema),
        targetResumeId: z.string().nullable().optional(),
      }),
      z.object({
        type: z.literal('text'),
        text: z.string(),
        inputFormat: z.literal('plain').optional(),
      }),
      z.object({
        type: z.literal('context-usage'),
        inputTokens: z.number(),
        outputTokens: z.number().optional(),
        reasoningTokens: z.number().optional(),
        estimated: z.boolean(),
        model: z.string(),
        sourceFingerprint: z.string(),
        targetResumeId: z.string().nullable().optional(),
      }),
      z.object({ type: z.literal('reasoning'), text: z.string() }),
      z.object({
        type: z.literal('revision'),
        proposalId: z.string(),
        feedback: z.string(),
      }),
      z.object({
        type: z.literal('skill-activity'),
        id: z.string(),
        skillId: z.string(),
        version: z.string(),
        displayName: z.string(),
        state: z.enum(['loading', 'ready', 'error']),
        error: z.string().optional(),
      }),
      toolCallSchema,
    ]),
  ),
})

const draftSchema = z.object({
  composerDraft: z.string(),
  composerReferences: z.array(userReferenceSchema),
  composerSkillIds: z.array(z.string()).default([]),
  composerLibrarySources: z
    .array(sourceRelationSchema)
    .nullable()
    .default(null),
  queuedMessages: z.array(
    z.object({
      id: z.string().uuid(),
      conversationId: z.string().nullable(),
      ownerId: z.string().uuid(),
      text: z.string(),
      references: z.array(userReferenceSchema),
      thinking: z.boolean(),
      createdAt: z.string(),
      targetResumeId: z.string().nullable().default(null),
      sources: z.array(sourceRelationSchema).optional(),
      proposalId: z.string().optional(),
      status: z.literal('unknown').optional(),
    }),
  ),
  pendingAssistantWrite: pendingMessageSchema.nullable().default(null),
  pendingMessageUpdates: z
    .array(
      pendingMessageSchema.extend({
        basis: z
          .union([toolCallSchema, pendingMessageSchema.shape.parts])
          .optional(),
        conflict: z.boolean().optional(),
      }),
    )
    .default([]),
})

const fields = Object.keys(draftSchema.shape) as (keyof Draft)[]
const unsaved = new Map<string, Draft>()

export function draftChanged(before: Draft, after: Draft) {
  return fields.some((field) => before[field] !== after[field])
}

export function readDraft(key: string | null): Draft {
  if (!key) return emptyDraft()

  const pending = unsaved.get(key)

  if (pending) return pending

  try {
    const raw = sessionStorage.getItem(key)

    if (raw) return draftSchema.parse(JSON.parse(raw))
  } catch {
    record('request', 'failed')
  }

  return emptyDraft()
}

export function draftStorageFailed(key: string | null) {
  return key !== null && unsaved.has(key)
}

export function writeDraft(key: string | null, state: Draft) {
  if (!key) return

  const draft = Object.fromEntries(
    fields.map((field) => [field, state[field]]),
  ) as Draft

  try {
    sessionStorage.setItem(key, JSON.stringify(draft))
    unsaved.delete(key)
  } catch {
    unsaved.set(key, draft)
    record('save', 'failed')
  }
}

export function clearOwnerDrafts(owner: string) {
  const prefix = `assistant-draft-v1:${owner}:`

  for (const key of unsaved.keys())
    if (key.startsWith(prefix)) unsaved.delete(key)

  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix)) sessionStorage.removeItem(key)
  } catch {
    record('save', 'failed')
  }
}
