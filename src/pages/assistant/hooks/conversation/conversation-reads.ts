import { create } from 'zustand'
import type {
  ConversationCursor,
  ConversationPage,
} from '@/modules/assistant/contracts/history'
import {
  loadAssistantConversations,
  readLatestMessages,
  resetConversationReads,
} from '@/modules/assistant/application/conversations-service'
import useUserStore from '@/store/user'
import useAssistantStore, { cancelActiveAssistantRun } from '../../store'
import { mergeConversations } from '@/modules/assistant/store/slices/history-slice'
import { readLastConversationId } from '@/modules/assistant/flows/sessions'

export const useConversationReadScope = create(() => ({
  owner: useUserStore.getState().currentUser?.id ?? null,
  generation: 0,
}))

let appliedPage: ConversationPage | undefined

let preload:
  | {
      expires: number
      list: ReturnType<typeof loadAssistantConversations>
      target: string | null
      messages?: ReturnType<typeof readLatestMessages>
    }
  | undefined

useUserStore.subscribe((state) => {
  const owner = state.currentUser?.id ?? null

  if (owner === useConversationReadScope.getState().owner) return

  preload = undefined
  appliedPage = undefined
  resetConversationReads()
  cancelActiveAssistantRun()
  useAssistantStore.getState().setConversations([])
  useAssistantStore.getState().setConversationView(null, [], {})

  useAssistantStore.setState({
    bootstrapGeneration: null,
    initializing: true,
    nextConversationCursor: null,
    loadingMoreConversations: false,
    searchOpen: false,
    conversationListError: false,
  })

  useConversationReadScope.setState((scope) => ({
    owner,
    generation: scope.generation + 1,
  }))
})

function preloadAssistantText() {
  import('../../components/message-bubble/text-part')
    .then(({ TextPart }) => TextPart.preload())
    .catch(() => undefined)
}

export function loadAssistantMessages(id: string, restoreOwner?: string) {
  return readLatestMessages(id, restoreOwner, preloadAssistantText)
}

export function preloadAssistantHistory() {
  const { owner } = useConversationReadScope.getState()

  if (!owner || (preload && preload.expires > Date.now())) return

  const active = useAssistantStore.getState()

  const target =
    active.bootstrapGeneration === null
      ? readLastConversationId()
      : active.activeConversationId

  const list = loadAssistantConversations(owner)
  const messages = target ? loadAssistantMessages(target, owner) : undefined

  list.catch(() => undefined)
  messages?.catch(() => undefined)
  preload = { list, messages, target, expires: Date.now() + 30_000 }
}

export function consumeAssistantPreload() {
  const prepared = preload

  preload = undefined

  return prepared && prepared.expires > Date.now() ? prepared : undefined
}

export async function loadMoreConversations(cursor: ConversationCursor) {
  const scope = useConversationReadScope.getState()
  const state = useAssistantStore.getState()

  if (!scope.owner || state.loadingMoreConversations) return

  useAssistantStore.setState({ loadingMoreConversations: true })

  try {
    const page = await loadAssistantConversations(scope.owner, cursor)

    if (scope !== useConversationReadScope.getState()) return

    useAssistantStore.setState((current) => {
      if (current.nextConversationCursor !== cursor) return {}

      return {
        conversations: mergeConversations(
          current.conversations,
          page.conversations,
        ),
        nextConversationCursor: page.next,
      }
    })
  } finally {
    if (scope === useConversationReadScope.getState())
      useAssistantStore.setState({ loadingMoreConversations: false })
  }
}

export function applyAssistantConversationPage(
  page: ConversationPage,
  preserve: boolean,
) {
  if (appliedPage !== page || !preserve) {
    const state = useAssistantStore.getState()

    const visibleIds = new Set(page.conversations.map((item) => item.id))

    const retained = state.conversations.filter(
      (item) =>
        item.id === state.activeConversationId || visibleIds.has(item.id),
    )

    const conversations = mergeConversations(retained, page.conversations)

    useAssistantStore.setState({
      conversations,
      nextConversationCursor: page.next,
    })

    appliedPage = page
  }

  useAssistantStore.setState({
    loadingConversations: false,
    conversationListError: false,
  })
}

export async function retryAssistantConversationList() {
  const scope = useConversationReadScope.getState()
  const state = useAssistantStore.getState()

  if (!scope.owner || state.loadingConversations) return
  if (
    state.bootstrapGeneration === null &&
    state.bootstrapError &&
    !state.bootstrapError.conversationId
  ) {
    useAssistantStore.setState({ bootstrapAttempt: state.bootstrapAttempt + 1 })

    return
  }

  useAssistantStore.setState({ loadingConversations: true })

  try {
    const page = await loadAssistantConversations(scope.owner)

    if (scope === useConversationReadScope.getState())
      applyAssistantConversationPage(page, true)
  } catch {
    if (scope === useConversationReadScope.getState())
      useAssistantStore.setState({
        loadingConversations: false,
        conversationListError: true,
      })
  }
}
