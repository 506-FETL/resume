import { createModelClient } from '@/modules/model/adapters/client'
import {
  captureAiQuotaIdentity,
  applyAiQuotaReservation,
} from '@/modules/model/store/ai-quota'

export const { callLLM, requestLLM } = createModelClient({
  captureReservation(userId) {
    const identity = captureAiQuotaIdentity(userId)

    return (receipt) => applyAiQuotaReservation(receipt, identity)
  },
})
