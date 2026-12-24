import { isAuthError } from '@supabase/supabase-js'
import { authFeedback } from '../application/auth/feedback'

export function authErrorMessage(error: unknown, fallback: string) {
  if (isAuthError(error)) return authFeedback(error.code, fallback)
  if (error instanceof TypeError) return '网络连接失败，请检查网络后重试。'

  return fallback
}
