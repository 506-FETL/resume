import { createModelClient } from '@/modules/model/adapters/client'
import {
  applyAiQuotaReservation,
  refetchAiQuota,
} from '@/modules/model/store/ai-quota'

export const { callLLM, requestLLM, createTurnRequest } = createModelClient({
  applyReservation: applyAiQuotaReservation,
  refetchQuota: refetchAiQuota,
})
