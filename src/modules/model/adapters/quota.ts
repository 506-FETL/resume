import type { AiQuota } from '../contracts/quota'
import supabase from '@/lib/transport/supabase/client'

// 只读当前登录用户的 UTC 日桶；函数不会写入或取行锁。
export async function getAiQuota(): Promise<AiQuota> {
  const { data, error } = await supabase.rpc('get_ai_quota')

  if (error) throw error

  if (
    typeof data?.plan !== 'string' ||
    !Number.isInteger(data.daily_limit) ||
    !Number.isInteger(data.used_today) ||
    !Number.isInteger(data.remaining) ||
    typeof data.reset_at !== 'string' ||
    typeof data.unlimited !== 'boolean'
  )
    throw new Error('额度数据异常，请重试')

  return {
    plan: data.plan,
    dailyLimit: data.daily_limit,
    usedToday: data.used_today,
    remaining: data.remaining,
    resetAt: data.reset_at,
    unlimited: data.unlimited,
  }
}
