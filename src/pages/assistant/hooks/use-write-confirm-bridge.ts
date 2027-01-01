import { useEffect } from 'react'
import { setConfirmHandler } from '@/modules/assistant/flows/confirmation'
import type { ConfirmDecision } from '@/modules/assistant/contracts/confirmation'
import useAssistantStore from '@/modules/assistant/store'

export function useWriteConfirmBridge() {
  useEffect(() => {
    let cancelActiveConfirm: (() => void) | null = null

    const detach = setConfirmHandler(
      (request, signal) =>
        new Promise((resolve) => {
          let settled = false
          let onAbort: () => void = () => {}

          let cancel = () => {}

          const finish = (decision: ConfirmDecision) => {
            if (settled) return

            settled = true
            signal?.removeEventListener('abort', onAbort)

            if (cancelActiveConfirm === cancel) cancelActiveConfirm = null
            if (
              useAssistantStore.getState().pendingConfirm?.id === request.id
            ) {
              const accepted = decision.kind === 'accept'

              useAssistantStore.setState({
                pendingConfirm: accepted
                  ? { ...request, status: 'applying' }
                  : null,
                runPhase: accepted ? 'applying' : 'generating',
                confirmationFeedback: '',
              })
            }

            resolve(decision)
          }

          onAbort = () => finish({ kind: 'reject' })
          cancel = () => finish({ kind: 'reject' })

          if (signal?.aborted) {
            finish({ kind: 'reject' })

            return
          }

          // eslint-disable-next-line @eslint-react/web-api/no-leaked-event-listener -- finish 和 effect cleanup 均会移除当前请求监听器。
          signal?.addEventListener('abort', onAbort, { once: true })
          cancelActiveConfirm = cancel

          useAssistantStore.setState({
            runPhase: 'confirming',
            confirmationFeedback: '',
            pendingConfirm: { ...request, status: 'pending', resolve: finish },
          })
        }),
      (id, status, result) => {
        const current = useAssistantStore.getState().pendingConfirm

        if (current?.id !== id || current.status !== 'applying') return
        if (status === 'applying') return

        useAssistantStore.setState({
          pendingConfirm:
            status === 'cancelled' ? null : { ...current, status, result },
          runPhase: 'generating',
        })
      },
    )

    return () => {
      cancelActiveConfirm?.()
      detach()
    }
  }, [])
}
