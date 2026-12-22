import { createModelClient } from '@/modules/model/adapters/call'
import {
  captureAiQuotaIdentity,
  applyAiQuotaReservation,
} from '@/store/ai-quota'
import supabase from '@/lib/transport/supabase/client'

export const { callLLM, requestLLM } = createModelClient({
  async session() {
    return (await supabase.auth.getSession()).data.session
  },
  captureReservation(userId) {
    const identity = captureAiQuotaIdentity(userId)

    return (receipt) => applyAiQuotaReservation(receipt, identity)
  },
})
