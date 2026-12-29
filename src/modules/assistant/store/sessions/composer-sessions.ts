import type { StoreApi } from 'zustand'
import type { AssistantStore } from '..'
import { emptyDraft, type Draft } from '../slices/composer-slice'
import {
  readDraft,
  writeDraft,
  draftChanged,
  draftStorageFailed,
  clearOwnerDrafts,
} from './draft-storage'

let reserved: { ownerId: string; view: number; conversationId: string } | null =
  null

// 切号仍可补写原账号的未确认回执，明确退出后不得恢复已清除的草稿。
const recoveryEpochs = new Map<string, number>()

export const getDraftRecoveryEpoch = (ownerId: string) =>
  recoveryEpochs.get(ownerId) ?? 0

export function reserveNewConversationDraft(
  store: StoreApi<AssistantStore>,
  ownerId: string,
  conversationId: string,
) {
  const state = store.getState()

  reserved = { ownerId, view: state.conversationViewVersion, conversationId }
  writeDraft(`assistant-draft-v1:${ownerId}:${conversationId}`, state)
  writeDraft(`assistant-draft-v1:${ownerId}:new`, emptyDraft())
}

export function updateConversationDraft(
  currentOwner: () => string | undefined,
  store: StoreApi<AssistantStore>,
  ownerId: string,
  conversationId: string,
  update: (draft: Draft) => Partial<Draft>,
  recoveryEpoch: number,
  options: { pauseQueue?: boolean } = {},
) {
  if (getDraftRecoveryEpoch(ownerId) !== recoveryEpoch) return

  if (
    currentOwner() === ownerId &&
    store.getState().activeConversationId === conversationId
  ) {
    store.setState({
      ...update(store.getState()),
      ...(options.pauseQueue === false ? {} : { queuePaused: true }),
    })

    return
  }

  const key = `assistant-draft-v1:${ownerId}:${conversationId}`
  const draft = readDraft(key)

  writeDraft(key, { ...draft, ...update(draft) })
}

export function installComposerSessions(
  store: StoreApi<AssistantStore>,
  initialOwner: string | null,
  subscribe: (
    listener: (owner: string | null, signedOut: boolean) => void,
  ) => () => void,
) {
  let owner = initialOwner
  let updating = false

  function keyFor({
    activeConversationId,
    conversationViewVersion,
  }: AssistantStore) {
    const reservation =
      reserved &&
      reserved.ownerId === owner &&
      reserved.view === conversationViewVersion
        ? reserved.conversationId
        : null

    return owner
      ? `assistant-draft-v1:${owner}:${activeConversationId ?? reservation ?? 'new'}`
      : null
  }

  function restore(key: string | null) {
    return {
      ...readDraft(key),
      queuePaused: true,
      draftStorageFailed: draftStorageFailed(key),
    }
  }

  store.setState(restore(keyFor(store.getState())))

  const stopDrafts = store.subscribe((state, previous) => {
    if (updating) return

    const key = keyFor(state)
    const previousKey = keyFor(previous)

    if (key === previousKey && !draftChanged(previous, state)) return

    updating = true

    try {
      if (key !== previousKey) {
        if (
          previous.activeConversationId === null &&
          state.streaming &&
          state.abortController
        ) {
          // 首条消息归入新建会话，排队项一并转移。
          store.setState({
            queuedMessages: state.queuedMessages.map((item) => ({
              ...item,
              conversationId: state.activeConversationId,
            })),
          })

          writeDraft(previousKey, emptyDraft())
        } else {
          store.setState({ ...restore(key), confirmationFeedback: '' })

          return
        }
      }

      writeDraft(key, store.getState())

      const failed = draftStorageFailed(key)

      if (state.draftStorageFailed !== failed)
        store.setState({ draftStorageFailed: failed })
    } finally {
      updating = false
    }
  })

  const stopOwner = subscribe((nextOwner, signedOut) => {
    if (nextOwner === owner) return

    reserved = null

    if (owner && !nextOwner && signedOut) {
      recoveryEpochs.set(owner, getDraftRecoveryEpoch(owner) + 1)
      clearOwnerDrafts(owner)
    }

    owner = nextOwner
    updating = true

    const current = store.getState()

    if (current.pendingConfirm?.status === 'pending')
      current.pendingConfirm.resolve({ kind: 'reject' })

    current.abortController?.abort()

    store.setState({
      ...restore(owner ? `assistant-draft-v1:${owner}:new` : null),
      activeConversationId: null,
      conversationViewVersion: current.conversationViewVersion + 1,
      contextCompaction: null,
      streaming: false,
      abortController: null,
      pendingConfirm: null,
      runPhase: current.abortController ? 'settling' : 'idle',
      confirmationFeedback: '',
      annotationTarget: null,
      explicitPreviewResumeId: null,
      previewResumeId: null,
      sourceViewer: null,
      queuePaused: true,
    })

    updating = false
  })

  return () => {
    stopOwner()
    stopDrafts()
  }
}
