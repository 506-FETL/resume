import supabase from '@/lib/transport/supabase/client'

export function sendRecoveryEmail(
  email: string,
  options: { redirectTo: string },
) {
  return supabase.auth.resetPasswordForEmail(email, options)
}
