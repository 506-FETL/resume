import { createModelClient } from '@/composition/model/client'
import {
  captureAiQuotaIdentity,
  applyAiQuotaReservation,
} from '@/store/ai-quota'

export const { callLLM, requestLLM } = createModelClient({
  captureReservation(userId) {
    const identity = captureAiQuotaIdentity(userId)

    return (receipt) => applyAiQuotaReservation(receipt, identity)
  },
})
