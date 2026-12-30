import { backgroundFailure } from '@/lib/diagnostics'
import type {
  ConversationCursor,
  ConversationPage,
} from '@/modules/assistant/contracts/history'
import {
  loadAssistantConversations,
  readLatestMessages,
  resetConversationReads,
} from '@/modules/assistant/application/conversations-service'
import useUserStore from '@/modules/identity/store'
import useAssistantStore from '@/modules/assistant/store'
import { mergeConversations } from '@/modules/assistant/store/slices/history-slice'
import { readLastConversationId } from '@/modules/assistant/store'

let appliedPage: ConversationPage | undefined

useUserStore.subscribe((state, previous) => {
  if (state.accountRevision === previous.accountRevision) return

  appliedPage = undefined
  resetConversationReads()
  useAssistantStore.getState().setConversations([])
  useAssistantStore.getState().setConversationView(null, [], {})

  useAssistantStore.setState({
    bootstrapped: false,
    initializing: true,
    nextConversationCursor: null,
    loadingMoreConversations: false,
    searchOpen: false,
    conversationListError: false,
  })
})

function preloadAssistantText() {
  import('../../components/message-bubble/text-part')
    .then(({ TextPart }) => TextPart.preload())
    .catch(backgroundFailure.request)
}

export function loadAssistantMessages(id: string, restore = false) {
  const owner = useUserStore.getState().currentUser?.id

  if (!owner) return Promise.reject(new Error('用户未登录'))

  return readLatestMessages(owner, id, restore, preloadAssistantText)
}

export function preloadAssistantHistory() {
  const owner = useUserStore.getState().currentUser?.id

  if (!owner) return

  const active = useAssistantStore.getState()

  const target = !active.bootstrapped
    ? readLastConversationId()
    : active.activeConversationId

  Promise.allSettled([
    loadAssistantConversations(owner),
    ...(target ? [loadAssistantMessages(target, true)] : []),
  ])
}

export async function loadMoreConversations(cursor: ConversationCursor) {
  const owner = useUserStore.getState().currentUser?.id
  const state = useAssistantStore.getState()

  if (!owner || state.loadingMoreConversations) return

  useAssistantStore.setState({ loadingMoreConversations: true })

  try {
    const page = await loadAssistantConversations(owner, cursor)

    if (owner !== useUserStore.getState().currentUser?.id) return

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
    if (owner === useUserStore.getState().currentUser?.id)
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
  const owner = useUserStore.getState().currentUser?.id
  const state = useAssistantStore.getState()

  if (!owner || state.loadingConversations) return
  if (
    !state.bootstrapped &&
    state.bootstrapError &&
    !state.bootstrapError.conversationId
  ) {
    useAssistantStore.setState({ bootstrapAttempt: state.bootstrapAttempt + 1 })

    return
  }

  useAssistantStore.setState({ loadingConversations: true })

  try {
    const page = await loadAssistantConversations(owner)

    if (owner === useUserStore.getState().currentUser?.id)
      applyAssistantConversationPage(page, true)
  } catch {
    if (owner === useUserStore.getState().currentUser?.id)
      useAssistantStore.setState({
        loadingConversations: false,
        conversationListError: true,
      })
  }
}
