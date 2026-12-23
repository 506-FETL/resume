export interface AiQuota {
  plan: string
  dailyLimit: number
  usedToday: number
  remaining: number
  lastResetDate: string
  quotaDate: string
  resetAt: string
  unlimited: boolean
}

export interface AiQuotaReservation {
  remaining: number
  dailyLimit: number
  resetAt: string
  unlimited: boolean
}

export interface AiQuotaRequestIdentity {
  userId: string
  generation: number
  revision: number
}

// 额度超限错误：供上层（P3 UI）识别并展示「明日 0 点恢复」等提示。
// 通过 code 字段稳定识别，避免依赖易变的 message 文案。
export class QuotaExceededError extends Error {
  readonly code = 'quota_exceeded' as const
  readonly remaining?: number
  readonly dailyLimit?: number
  readonly resetAt?: string

  constructor(
    info: { remaining?: number; dailyLimit?: number; resetAt?: string } = {},
  ) {
    super('AI 每日额度已用尽，明日 0 点恢复')
    this.name = 'QuotaExceededError'
    this.remaining = info.remaining
    this.dailyLimit = info.dailyLimit
    this.resetAt = info.resetAt
  }
}
