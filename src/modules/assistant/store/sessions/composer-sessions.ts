import type { StoreApi } from 'zustand'
import type { AssistantStore } from '..'
import { emptyDraft } from '../slices/composer-slice'
import {
  readDraft,
  writeDraft,
  draftStorageFailed,
  clearOwnerDrafts,
} from './draft-storage'
import { uniqueReferences } from '../../application/references'
import type { AiUserReference } from '../../contracts/types'

function key(owner: string | null, conversation: string | null) {
  return owner
    ? 'assistant-draft-v1:' + owner + ':' + (conversation ?? 'new')
    : null
}

export function attachUploadedFile(
  owner: string,
  id: string,
  reference: AiUserReference,
) {
  const target = key(owner, id)
  const draft = readDraft(target)

  writeDraft(target, {
    ...draft,
    composerReferences: uniqueReferences([
      ...draft.composerReferences,
      reference,
    ]),
  })
}

export function installComposerSessions(
  store: StoreApi<AssistantStore>,
  initialOwner: string | null,
  subscribe: (
    listener: (owner: string | null, signedOut: boolean) => void,
  ) => () => void,
) {
  let owner = initialOwner

  const restore = (target: string | null) =>
    store.setState({
      ...readDraft(target),
      draftStorageFailed: draftStorageFailed(target),
      queuePaused: true,
      confirmationFeedback: '',
    })

  const flush = () => {
    const state = store.getState()
    const target = key(owner, state.activeConversationId)

    writeDraft(target, state)
    store.setState({ draftStorageFailed: draftStorageFailed(target) })
  }

  restore(key(owner, store.getState().activeConversationId))
  globalThis.addEventListener?.('pagehide', flush)

  const stop = store.subscribe((state, previous) => {
    const id = state.activeConversationId

    if (id === previous.activeConversationId) return

    const last = key(owner, previous.activeConversationId)

    if (
      id &&
      !previous.activeConversationId &&
      state.conversationViewVersion === previous.conversationViewVersion
    ) {
      // 首次发送或上传分配了会话 ID，正在输入的内容留在当前窗口。
      writeDraft(last, emptyDraft())

      store.setState({
        queuedMessages: state.queuedMessages.map((item) => ({
          ...item,
          conversationId: id,
        })),
      })

      return
    }

    writeDraft(last, previous)
    restore(key(owner, id))
  })

  const stopOwner = subscribe((next, signedOut) => {
    if (next === owner) return

    const state = store.getState()

    if (state.pendingConfirm?.status === 'pending')
      state.pendingConfirm.resolve({ kind: 'reject' })

    state.abortController?.abort()
    flush()

    store.setState({
      activeConversationId: null,
      streaming: false,
      abortController: null,
      pendingConfirm: null,
      runPhase: 'idle',
      sourceViewer: null,
    })

    if (owner && signedOut) clearOwnerDrafts(owner)

    owner = next
    restore(key(owner, null))
  })

  return () => {
    globalThis.removeEventListener?.('pagehide', flush)
    stop()
    stopOwner()
  }
}
