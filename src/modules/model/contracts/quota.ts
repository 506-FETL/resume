export interface AiQuotaReservation {
  remaining: number
  dailyLimit: number
  resetAt: string
  unlimited: boolean
}

export interface AiQuotaRequestIdentity {
  userId: string
  generation: number
}
