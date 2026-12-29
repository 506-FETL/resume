import { z } from 'zod'
import { userReferenceSchema } from '@/modules/assistant/application/references'
import { record } from '@/lib/diagnostics'
import { emptyDraft, type Draft } from '../slices/composer-slice'

const draftSchema = z.object({
  composerDraft: z.string(),
  composerReferences: z.array(userReferenceSchema),
})

const fields = Object.keys(emptyDraft()) as (keyof Draft)[]
// 排队消息和失败的工具、回复只在本页重试，切换会话时按原账号和会话恢复。
const sessions = new Map<string, Draft>()
const failed = new Set<string>()

export function draftChanged(before: Draft, after: Draft) {
  return fields.some((field) => before[field] !== after[field])
}

export function readDraft(key: string | null): Draft {
  if (!key) return emptyDraft()

  const current = sessions.get(key)

  if (current) return current

  try {
    const raw = sessionStorage.getItem(key)

    if (raw) return { ...emptyDraft(), ...draftSchema.parse(JSON.parse(raw)) }
  } catch {
    record('request', 'failed')
  }

  return emptyDraft()
}

export function draftStorageFailed(key: string | null) {
  return key !== null && failed.has(key)
}

export function writeDraft(key: string | null, state: Draft) {
  if (!key) return

  const draft = Object.fromEntries(
    fields.map((field) => [field, state[field]]),
  ) as Draft

  const { composerDraft, composerReferences } = draft

  try {
    if (composerDraft || composerReferences.length)
      sessionStorage.setItem(
        key,
        JSON.stringify({ composerDraft, composerReferences }),
      )
    else sessionStorage.removeItem(key)

    failed.delete(key)
  } catch {
    failed.add(key)
    record('save', 'failed')
  }

  if (
    failed.has(key) ||
    draft.pendingAssistantWrite ||
    draft.pendingMessageUpdates.length ||
    draft.queuedMessages.length ||
    draft.composerSkillIds.length ||
    draft.composerLibrarySources
  )
    sessions.set(key, draft)
  else sessions.delete(key)
}

export function clearOwnerDrafts(owner: string) {
  const prefix = `assistant-draft-v1:${owner}:`

  for (const key of sessions.keys())
    if (key.startsWith(prefix)) {
      sessions.delete(key)
      failed.delete(key)
    }

  try {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix)) sessionStorage.removeItem(key)
  } catch {
    record('save', 'failed')
  }
}
