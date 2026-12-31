import type { AssistantRouteState, OpenConversationOptions } from '../types'
import { useCallback, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { accountIdentity } from '@/modules/identity/store/account'
import {
  getConversations,
  getThread,
  removeConversationLocal,
} from '@/modules/assistant/application/conversation-history'
import { useSidebar } from '@/components/ui/sidebar'
import {
  forgetAssistantReturnPath,
  resolveAssistantReturnPath,
} from '@/routes/assistant/navigation'
import type { ConversationRemovalIntent } from '@/modules/assistant/contracts/history'
import {
  deleteConversation,
  getHistoricalMessage,
} from '@/modules/assistant/application/conversations-service'
import { CONVERSATION_BOTTOM_TARGET } from '../const'
import { loadAssistantMessages } from './conversation/conversation-reads'
import { getErrorMessage } from '@/utils/error'
import { useExperienceSourcesStore } from '@/modules/experience/store'
import useAssistantStore, {
  cancelActiveAssistantRun,
  clearLastConversationId,
  writeLastConversationId,
} from '@/modules/assistant/store'

function leaveConversation() {
  cancelActiveAssistantRun()

  const state = useAssistantStore.getState()
  const last = getThread(state.activeConversationId).messages.at(-1)

  // 导航后原请求不再替换临时气泡，空白会话还会复用同一份消息列表。
  if (last?.id.startsWith('local-')) state.removeMessage(last.id)

  useAssistantStore.setState({ abortController: null, runPhase: 'idle' })
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false

  return target.matches('input, textarea, [contenteditable="true"]')
}

function isPageReload(): boolean {
  const navigation = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined

  return navigation?.type === 'reload'
}

export function useAssistantNavigation(bindShortcuts = false) {
  const navigate = useNavigate()
  const location = useLocation()
  const { setOpenMobile } = useSidebar()

  useEffect(() => {
    if (!bindShortcuts) return

    const routeState = location.state as AssistantRouteState | null

    if (!routeState?.from && !isPageReload()) forgetAssistantReturnPath()
  }, [bindShortcuts, location.state])

  const closeOverlays = useCallback(() => {
    setOpenMobile(false)

    useAssistantStore.setState({
      searchOpen: false,
    })
  }, [setOpenMobile])

  const openSearch = useCallback(() => {
    setOpenMobile(false)
    useAssistantStore.getState().setSearchOpen(true)
  }, [setOpenMobile])

  const openConversation = useCallback(
    async (
      id: string,
      options: OpenConversationOptions = {},
    ): Promise<boolean> => {
      const state = useAssistantStore.getState()
      const owner = accountIdentity.getState().userId

      if (!owner) return false
      if (
        state.activeConversationId === id &&
        !('targetMessageId' in options)
      ) {
        useAssistantStore.setState({ pendingConversationId: null })

        if (options.closeOverlays !== false) closeOverlays()

        return true
      }

      leaveConversation()

      useAssistantStore.setState({
        bootstrapError: null,
        pendingConversationId: id,
      })

      const ownView = () =>
        useAssistantStore.getState().pendingConversationId === id

      try {
        const sameConversation = state.activeConversationId === id

        const page = sameConversation
          ? getThread(id)
          : await loadAssistantMessages(owner, id)

        if (!ownView()) return false
        if (!page) throw new Error('该对话已被删除')

        const target = options.targetMessageId
        let historicalMatch = null

        if (
          target &&
          target !== CONVERSATION_BOTTOM_TARGET &&
          !page.messages.some((message) => message.id === target)
        ) {
          historicalMatch = await getHistoricalMessage(owner, id, target)

          if (!ownView()) return false
          if (!historicalMatch)
            throw new Error('这条历史消息已被删除，请重新搜索')
        }

        state.setConversationView(id, {
          targetMessageId: target,
          historicalMatch,
        })

        writeLastConversationId(id)

        if (options.closeOverlays !== false) closeOverlays()

        return true
      } catch (error) {
        if (useAssistantStore.getState().pendingConversationId === id) {
          useAssistantStore.setState({
            pendingConversationId: null,
            ...(state.pendingConversationId !== null &&
              !state.activeConversationId && {
                bootstrapError: {
                  message: getErrorMessage(error),
                  conversationId: id,
                },
              }),
          })

          toast.error('加载消息失败', { description: getErrorMessage(error) })
        }

        return false
      }
    },
    [closeOverlays],
  )

  const startNewConversation = useCallback(() => {
    leaveConversation()
    clearLastConversationId()
    useAssistantStore.getState().setConversationView(null)
    closeOverlays()
  }, [closeOverlays])

  const deleteAndSelectConversation = useCallback(
    async (intent: ConversationRemovalIntent) => {
      const { id } = intent

      const conversations = getConversations()
      const { activeConversationId } = useAssistantStore.getState()

      const deletedIndex = conversations.findIndex(
        (conversation) => conversation.id === id,
      )

      const candidate =
        conversations[deletedIndex + 1] ??
        conversations[deletedIndex - 1] ??
        null

      try {
        if (activeConversationId === id) cancelActiveAssistantRun()

        await deleteConversation(intent)

        const stillSelected =
          useAssistantStore.getState().activeConversationId === id

        useExperienceSourcesStore.getState().invalidate()
        removeConversationLocal(id)
        toast.success('已删除会话')

        if (!stillSelected) return

        clearLastConversationId(id)

        useAssistantStore.getState().setConversationView(null)

        if (candidate) await openConversation(candidate.id)
      } catch (error) {
        useExperienceSourcesStore.getState().invalidate()
        toast.error('删除尚未完成', { description: getErrorMessage(error) })
      }
    },
    [openConversation],
  )

  const returnToWorkspace = useCallback(() => {
    cancelActiveAssistantRun()
    closeOverlays()

    const routeState = location.state as AssistantRouteState | null

    navigate(resolveAssistantReturnPath(routeState?.from, isPageReload()))
  }, [closeOverlays, location.state, navigate])

  useEffect(() => {
    if (!bindShortcuts) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return

      const modifier = event.metaKey || event.ctrlKey

      if (modifier && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openSearch()

        return
      }

      if (
        modifier &&
        event.shiftKey &&
        event.key.toLowerCase() === 'o' &&
        !isEditableTarget(event.target)
      ) {
        event.preventDefault()
        startNewConversation()
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [bindShortcuts, openSearch, startNewConversation])

  return {
    openConversation,
    openSearch,
    startNewConversation,
    deleteAndSelectConversation,
    returnToWorkspace,
  }
}
