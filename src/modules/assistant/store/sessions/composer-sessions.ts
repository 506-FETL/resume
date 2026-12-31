import type { StoreApi } from 'zustand'
import type { AssistantStore } from '..'
import { z } from 'zod'
import { userReferenceSchema } from '../../application/references'
import { emptyDraft, type Draft } from '../slices/composer-slice'
import { draftKey } from './draft-storage'

const schema = z.object({
  composerDraft: z.string(),
  composerReferences: z.array(userReferenceSchema),
})

function readDraft(key: string) {
  try {
    return {
      ...emptyDraft(),
      ...schema.parse(JSON.parse(sessionStorage.getItem(key) ?? 'null')),
    }
  } catch {
    return emptyDraft()
  }
}

function saveDraft(key: string, { composerDraft, composerReferences }: Draft) {
  try {
    if (composerDraft || composerReferences.length)
      sessionStorage.setItem(
        key,
        JSON.stringify({ composerDraft, composerReferences }),
      )
    else sessionStorage.removeItem(key)
  } catch {
    // 存储受限时仍可在当前会话输入。
  }
}

// 仅排队中的消息留在本页，刷新后不会自行恢复发送。
const queues = new Map<string, Draft['queuedMessages']>()

export function switchDraft(
  owner: string | undefined,
  id: string | null,
  previous?: AssistantStore,
) {
  if (!owner) return emptyDraft()
  if (previous?.queuedMessages.length)
    queues.set(
      draftKey(owner, previous.activeConversationId),
      previous.queuedMessages,
    )

  const key = draftKey(owner, id)
  const queuedMessages = queues.get(key) ?? []

  queues.delete(key)

  return {
    ...readDraft(key),
    queuedMessages,
    queuePaused: true,
    confirmationFeedback: '',
  }
}

export function moveDraft(owner: string | undefined, id: string, draft: Draft) {
  if (!owner) return

  saveDraft(draftKey(owner, id), draft)
  saveDraft(draftKey(owner, null), emptyDraft())
}

export function installComposerSessions(
  store: StoreApi<AssistantStore>,
  owner: () => string | undefined,
) {
  return store.subscribe((state, previous) => {
    if (
      state.activeConversationId !== previous.activeConversationId ||
      (state.composerDraft === previous.composerDraft &&
        state.composerReferences === previous.composerReferences)
    )
      return

    const user = owner()

    if (user) saveDraft(draftKey(user, state.activeConversationId), state)
  })
}
