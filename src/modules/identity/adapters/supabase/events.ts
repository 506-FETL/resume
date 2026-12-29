import supabase from '@/lib/transport/supabase/client'
import type { SupabaseUser } from '@/modules/identity/store/account'

export function watchSessionUser(consumer: (user: SupabaseUser) => void) {
  return supabase.auth.onAuthStateChange((_event, session) => {
    consumer(session?.user ?? null)
  }).data.subscription
}

export function watchAccessRecovery(renewed: () => void) {
  return supabase.auth.onAuthStateChange((event, session) => {
    if (
      session?.access_token &&
      (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN')
    )
      renewed()
  }).data.subscription
}
