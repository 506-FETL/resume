export interface AiQuotaReservation {
  remaining: number
  dailyLimit: number
  resetAt: string
  unlimited: boolean
}

export interface AiQuota extends AiQuotaReservation {
  plan: string
  usedToday: number
}

export class QuotaExceededError extends Error {
  readonly code = 'quota_exceeded' as const
  readonly remaining?: number
  readonly dailyLimit?: number
  readonly resetAt?: string

  constructor(
    info: { remaining?: number; dailyLimit?: number; resetAt?: string } = {},
  ) {
    super('剩余额度不够完成这次操作')
    this.name = 'QuotaExceededError'
    this.remaining = info.remaining
    this.dailyLimit = info.dailyLimit
    this.resetAt = info.resetAt
  }
}
