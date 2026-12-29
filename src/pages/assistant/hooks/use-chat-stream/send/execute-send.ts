import { backgroundFailure } from '@/lib/diagnostics'
import {
  discardEmptyConversation,
  createConversation,
  insertMessage,
} from '@/modules/assistant/application/conversations-service'
import { MessageWriteRejected } from '@/modules/assistant/contracts/history'
import { makeLocalMessage } from '../response/messages'
import type { HistoryRewrite } from '../types'
import { prepareSendHistory } from '../prepare/prepare-history'
import { streamAssistantResponse } from '../response/stream-response'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import { toast } from 'sonner'
import { prepareQuestion } from '@/modules/assistant/application/run/question'
import type { AssistantSubmission } from '@/modules/assistant/store/slices/composer-slice'
import type { AssistantRun } from '@/modules/assistant/flows/tools/assistant-run'
import {
  getAssistantAccountGeneration,
  updateConversationDraft,
} from '@/modules/assistant/store'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'
import { DEFAULT_CONVERSATION_TITLE } from '../../../const'
import useAssistantStore from '@/modules/assistant/store'
import { writeLastConversationId } from '../../../utils'
import { TextPart } from '../../../components/message-bubble/text-part'

export async function executeSend(
  trimmed: string,
  references: AiUserReference[],
  rewrite: HistoryRewrite | undefined,
  submission: AssistantSubmission | undefined,
  execution: AssistantRun,
): Promise<'complete' | 'interrupted' | 'paused'> {
  const truncateFrom = rewrite?.boundary

  if (!trimmed && !references.length && truncateFrom?.role !== 'assistant')
    return 'paused'

  const initialState = useAssistantStore.getState()
  const initialConversationId = initialState.activeConversationId
  const initialUserId = useUserStore.getState().currentUser?.id

  if (
    !initialUserId ||
    initialUserId !== execution.ownerId ||
    getAssistantAccountGeneration() !== execution.accountGeneration ||
    initialConversationId !== execution.conversationId
  )
    return 'paused'

  if (
    initialState.streaming ||
    initialState.loadingMessages ||
    initialState.loadingOlder ||
    (initialConversationId &&
      initialState.inFlightConversationIds[initialConversationId])
  )
    return 'paused'
  if (
    truncateFrom &&
    (!initialConversationId ||
      !initialUserId ||
      truncateFrom.conversationId !== initialConversationId ||
      truncateFrom.userId !== initialUserId)
  )
    return 'paused'

  // 正文分包与会话准备并行，失败仍由回复区的重试入口处理。
  TextPart.preload().catch(backgroundFailure.script)

  import('@/modules/assistant/flows/tools/register').catch(
    backgroundFailure.script,
  )

  // 1. 同步占用运行锁；重跑保留原消息，普通发送立即上屏。
  const turn = prepareQuestion(
    trimmed,
    references,
    submission?.sources ?? [],
    execution.targetResumeId,
    submission?.proposalId,
  )

  const { frozenSources, userParts } = turn
  const localUser = makeLocalMessage('user', userParts)
  const userMessageId = execution.submissionId
  const assistantMessageId = crypto.randomUUID()
  const controller = execution.controller
  let identityChanged = false

  const unsubscribeIdentity = useUserStore.subscribe((state) => {
    if (state.currentUser?.id !== initialUserId) {
      identityChanged = true
      controller.abort()
    }
  })

  execution.completion
    .finally(unsubscribeIdentity)
    .catch(backgroundFailure.cleanup)

  const ownsView = () =>
    !identityChanged &&
    getAssistantAccountGeneration() === execution.accountGeneration &&
    useUserStore.getState().currentUser?.id === initialUserId

  let lockedConversationId = initialConversationId

  const lockConversation = (id: string) => {
    lockedConversationId = id
    useAssistantStore.getState().beginConversationRun(id)
  }

  const finishConversationRun = () => {
    if (lockedConversationId) {
      useAssistantStore.getState().finishConversationRun(lockedConversationId)

      lockedConversationId = null
    }
  }

  const ownsCurrentRun = (expectedConversationId?: string) => {
    const state = useAssistantStore.getState()

    return (
      ownsView() &&
      state.abortController === controller &&
      !controller.signal.aborted &&
      useUserStore.getState().currentUser?.id === initialUserId &&
      (!expectedConversationId ||
        state.activeConversationId === expectedConversationId)
    )
  }

  useAssistantStore.setState((state) => ({
    messages:
      truncateFrom || state.messages.some((m) => m.id === userMessageId)
        ? state.messages
        : [...state.messages, localUser],
    streaming: true,
    pendingConfirm: null,
    runPhase: 'preparing',
    streamingText: '',
    streamingParts: [],
    streamingUsage: null,
    abortController: controller,
  }))

  if (initialConversationId) lockConversation(initialConversationId)

  // 重跑用一次事务替换分支并保存新用户消息，之后只生成回复。
  if (rewrite && initialConversationId) {
    const prepared = await prepareSendHistory(
      rewrite,
      initialState,
      execution,
      { ownsView, ownsCurrentRun, finishConversationRun },
      turn,
    )

    if (!prepared) return 'paused'

    return streamAssistantResponse(
      execution,
      prepared,
      {
        conversationId: initialConversationId,
        isNewConversation: false,
        assistantMessageId,
        thinking: submission?.thinking ?? initialState.deepThinking,
      },
      { ownsView, ownsCurrentRun, finishConversationRun },
    )
  }

  // 2. 后台确保会话存在
  let conversationId = initialConversationId

  let isNewConversation = Boolean(
    initialConversationId &&
    !initialState.hasMoreMessages &&
    !initialState.messages.some((message) => message.role === 'user') &&
    initialState.conversations.find(
      (conversation) => conversation.id === initialConversationId,
    )?.title === DEFAULT_CONVERSATION_TITLE,
  )

  try {
    if (!conversationId) {
      const conv = await createConversation(DEFAULT_CONVERSATION_TITLE, {
        ownerId: initialUserId,
      })

      if (
        !ownsView() ||
        controller.signal.aborted ||
        useAssistantStore.getState().abortController !== controller
      ) {
        await discardEmptyConversation(conv).catch(() => {
          console.warn('未能确认空会话是否已清理')
        })

        if (useAssistantStore.getState().abortController === controller) {
          useAssistantStore.getState().removeMessage(localUser.id)

          useAssistantStore.setState({
            streaming: false,
            abortController: null,
          })
        }

        finishConversationRun()

        return controller.signal.aborted ? 'interrupted' : 'paused'
      }

      conversationId = conv.id
      execution.conversationId = conv.id
      isNewConversation = true
      lockConversation(conv.id)
      useAssistantStore.getState().upsertConversation(conv)
      useAssistantStore.getState().setActiveConversationId(conv.id)
      writeLastConversationId(conv.id)
    }
  } catch (error) {
    if (controller.signal.aborted) {
      if (useAssistantStore.getState().abortController === controller) {
        useAssistantStore.getState().removeMessage(localUser.id)

        useAssistantStore.setState({
          streaming: false,
          abortController: null,
        })
      }

      finishConversationRun()

      return 'interrupted'
    }

    if (ownsCurrentRun()) {
      useAssistantStore.getState().removeMessage(localUser.id)

      useAssistantStore.setState((state) => ({
        streaming: false,
        streamingText: '',
        streamingParts: [],
        abortController: null,
        queuePaused: true,
        queuedMessages: [
          {
            id: userMessageId,
            ownerId: initialUserId!,
            conversationId: null,
            text: trimmed,
            references,
            thinking: submission?.thinking ?? initialState.deepThinking,
            createdAt: submission?.createdAt ?? localUser.createdAt,
            targetResumeId: execution.targetResumeId,
            sources: frozenSources,
          },
          ...state.queuedMessages,
        ],
      }))

      toast.error('创建会话失败', { description: getErrorMessage(error) })
    }

    finishConversationRun()

    return 'paused'
  }

  // 3. 落库用户消息，用服务端行替换本地临时行
  try {
    const savedUser = await insertMessage(
      conversationId,
      {
        id: userMessageId,
        role: 'user',
        parts: userParts,
        checkOnly: submission?.status === 'unknown',
      },
      (owner) => owner === initialUserId && ownsView(),
    )

    if (!ownsCurrentRun(conversationId)) {
      const state = useAssistantStore.getState()

      if (
        state.activeConversationId === conversationId &&
        ownsView() &&
        (!state.abortController || state.abortController === controller)
      ) {
        state.replaceMessage(localUser.id, savedUser)

        if (state.abortController === controller)
          useAssistantStore.setState({
            streaming: false,
            streamingText: '',
            streamingParts: [],
            abortController: null,
          })
      }

      finishConversationRun()

      return controller.signal.aborted ? 'interrupted' : 'paused'
    }

    useAssistantStore.getState().replaceMessage(localUser.id, savedUser)
  } catch (error) {
    const state = useAssistantStore.getState()

    if (
      state.activeConversationId === conversationId &&
      ownsView() &&
      state.abortController === controller
    ) {
      state.removeMessage(localUser.id)

      useAssistantStore.setState({
        streaming: false,
        streamingText: '',
        streamingParts: [],
        abortController: null,
      })
    }

    const checking = submission?.status === 'unknown'
    const rejected = !checking && error instanceof MessageWriteRejected

    updateConversationDraft(
      useAssistantStore,
      initialUserId!,
      conversationId,
      (state) => ({
        queuedMessages: [
          {
            id: userMessageId,
            ownerId: initialUserId!,
            conversationId,
            text: trimmed,
            references,
            thinking: submission?.thinking ?? initialState.deepThinking,
            createdAt: submission?.createdAt ?? localUser.createdAt,
            targetResumeId: execution.targetResumeId,
            sources: frozenSources,
            proposalId: submission?.proposalId,
            status: rejected ? undefined : ('unknown' as const),
          },
          ...state.queuedMessages,
        ],
      }),
      execution.accountGeneration,
    )

    if (ownsView()) {
      if (rejected)
        toast.error('消息未发送，已保留在队列', {
          description: getErrorMessage(error),
        })
      else
        toast.error(
          checking
            ? '消息仍未确认。请核对对话并保留原文，移除队列中的消息后可重新发送。'
            : '暂时无法确认发送结果，消息已留在队列',
        )
    }

    finishConversationRun()

    return 'paused'
  }

  return streamAssistantResponse(
    execution,
    turn,
    {
      conversationId,
      isNewConversation,
      assistantMessageId,
      thinking:
        submission?.thinking ?? useAssistantStore.getState().deepThinking,
    },
    { ownsView, ownsCurrentRun, finishConversationRun },
  )
}
