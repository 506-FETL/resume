import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import type { AiQuota, AiQuotaReservation } from '../contracts/quota'

export const quotaKey = (userId?: string) => ['ai-quota', userId] as const

export function applyAiQuotaReservation(
  receipt: AiQuotaReservation,
  userId: string,
) {
  const queryKey = quotaKey(userId)
  const quota = client.getQueryData<AiQuota>(queryKey)

  // 预扣回包没有完整的套餐信息。首屏尚未读完时，直接重取完整额度。
  if (!quota) {
    refreshQueries({ queryKey })

    return
  }

  client.cancelQueries({ queryKey })

  client.setQueryData<AiQuota>(queryKey, {
    ...quota,
    ...receipt,
    usedToday: receipt.unlimited
      ? quota.usedToday
      : Math.max(0, receipt.dailyLimit - receipt.remaining),
  })
}

export function refetchAiQuota() {
  return refreshQueries({ queryKey: ['ai-quota'] })
}
