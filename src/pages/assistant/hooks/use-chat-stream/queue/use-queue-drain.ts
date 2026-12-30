import type { useRunSend } from '../send/use-run-send'
import { loadDefaultSources } from '../../../store/source-scope'
import { interruption } from '../response/interruption'
import { useCallback } from 'react'
import { toast } from 'sonner'
import { isCancelledError } from '@tanstack/react-query'
import { assistantRunner as runner } from '@/modules/assistant/flows/tools/assistant-run'
import {
  getAssistantAccountGeneration,
  updateConversationDraft,
} from '@/modules/assistant/store'
import {
  saveMessageUpdate,
  keepUnsavedReply,
} from '../../../runtime/message-persistence'
import { recoverAssistantReply } from '@/modules/assistant/flows/reply'
import useUserStore from '@/modules/identity/store'
import { getErrorMessage } from '@/utils/error'
import useAssistantStore from '@/modules/assistant/store'

export function useQueueDrain(runSend: ReturnType<typeof useRunSend>) {
  const drainQueue = useCallback(
    function drainQueue() {
      return runner
        .start(async () => {
          while (true) {
            const state = useAssistantStore.getState()
            const next = state.queuedMessages[0]
            const viewVersion = state.conversationViewVersion
            const ownerId = useUserStore.getState().currentUser?.id

            if (state.queuePaused || state.loadingMessages || !ownerId) break

            const pendingUpdate = state.pendingMessageUpdates[0]

            if (pendingUpdate) {
              const accountGeneration = getAssistantAccountGeneration()

              useAssistantStore.setState({ runPhase: 'saving' })

              try {
                if (
                  pendingUpdate.userId !== ownerId ||
                  pendingUpdate.conversationId !== state.activeConversationId
                )
                  throw new Error('待确认消息与当前会话不一致')

                const saved = await saveMessageUpdate(
                  pendingUpdate,
                  accountGeneration,
                )

                updateConversationDraft(
                  useAssistantStore,
                  ownerId,
                  pendingUpdate.conversationId,
                  (draft) => ({
                    pendingMessageUpdates: saved
                      ? draft.pendingMessageUpdates.filter(
                          (message) => message.id !== pendingUpdate.id,
                        )
                      : draft.pendingMessageUpdates.map((message) =>
                          message.id === pendingUpdate.id
                            ? { ...message, conflict: true }
                            : message,
                        ),
                  }),
                  accountGeneration,
                )

                if (!saved) break
              } catch (error) {
                if (
                  useUserStore.getState().currentUser?.id !== ownerId ||
                  useAssistantStore.getState().conversationViewVersion !==
                    viewVersion
                )
                  break

                toast.error('修改记录仍未保存，队列已暂停', {
                  description: getErrorMessage(error),
                })

                useAssistantStore.setState({ queuePaused: true })
                break
              }

              if (
                useUserStore.getState().currentUser?.id !== ownerId ||
                useAssistantStore.getState().conversationViewVersion !==
                  viewVersion
              )
                break

              useAssistantStore.setState({ queuePaused: false })
              continue
            }

            const pending = state.pendingAssistantWrite
            const accountGeneration = getAssistantAccountGeneration()

            if (pending) {
              if (
                pending.userId !== ownerId ||
                pending.conversationId !== state.activeConversationId
              )
                break

              useAssistantStore.setState({ runPhase: 'saving' })

              const currentOwner = () =>
                useUserStore.getState().currentUser?.id === ownerId &&
                getAssistantAccountGeneration() === accountGeneration

              try {
                const saved = await recoverAssistantReply(pending, currentOwner)

                const current = useAssistantStore.getState()

                if (!currentOwner()) break
                if (current.activeConversationId !== pending.conversationId) {
                  updateConversationDraft(
                    useAssistantStore,
                    ownerId,
                    pending.conversationId,
                    () => ({ pendingAssistantWrite: null }),
                    accountGeneration,
                  )

                  break
                }

                useAssistantStore.setState({ pendingAssistantWrite: null })

                if (
                  current.messages.some((message) => message.id === pending.id)
                )
                  current.replaceMessage(pending.id, saved)
                else current.appendMessage(saved)
              } catch (error) {
                keepUnsavedReply(pending, error, accountGeneration)

                break
              }

              continue
            }

            if (
              !next ||
              next.ownerId !== ownerId ||
              next.conversationId !== state.activeConversationId
            )
              break

            let sources = next.sources

            if (!sources) {
              try {
                sources = await loadDefaultSources(next, state.messages)
              } catch (error) {
                const current = useAssistantStore.getState()

                if (current.queuedMessages[0] !== next || current.queuePaused)
                  continue

                throw error
              }
            }

            // 补页期间发送会被拒绝，等历史消息合并完成再取出队首。
            if (useAssistantStore.getState().loadingOlder)
              await new Promise<void>((resolve) => {
                const unsubscribe = useAssistantStore.subscribe((current) => {
                  if (current.loadingOlder) return

                  unsubscribe()
                  resolve()
                })
              })

            const ready = useAssistantStore.getState()

            if (
              ready.queuedMessages[0] !== next ||
              ready.queuePaused ||
              ready.loadingMessages
            )
              continue

            useAssistantStore.setState({
              queuedMessages: ready.queuedMessages.slice(1),
            })

            const outcome = await runSend(
              next.text,
              next.references,
              undefined,
              { ...next, sources },
            )

            const current = useAssistantStore.getState()

            const stillOwnsView =
              ownerId === useUserStore.getState().currentUser?.id &&
              current.conversationViewVersion === viewVersion

            if (!stillOwnsView) break
            if (
              outcome === 'paused' ||
              (outcome === 'interrupted' &&
                !interruption.continueAfterInterruption)
            ) {
              useAssistantStore.setState({ queuePaused: true })
              interruption.continueAfterInterruption = false
              break
            }

            interruption.continueAfterInterruption = false
          }

          if (!useAssistantStore.getState().streaming)
            useAssistantStore.setState({ runPhase: 'idle' })
        })
        .catch((error) => {
          if (isCancelledError(error)) return

          useAssistantStore.setState({ queuePaused: true, runPhase: 'idle' })
          toast.error('发送已暂停', { description: getErrorMessage(error) })
        })
        .finally(() => {
          const state = useAssistantStore.getState()
          const next = state.queuedMessages[0]

          if (
            !runner.busy &&
            !state.queuePaused &&
            !state.loadingMessages &&
            next?.ownerId === useUserStore.getState().currentUser?.id &&
            next.conversationId === state.activeConversationId
          )
            queueMicrotask(() => drainQueue())
        })
    },
    [runSend],
  )

  return drainQueue
}
