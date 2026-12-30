import { createModelClient } from '@/modules/model/adapters/client'
import { applyAiQuotaReservation } from '@/modules/model/store/ai-quota'

export const { callLLM, requestLLM } = createModelClient({
  applyReservation: applyAiQuotaReservation,
})
