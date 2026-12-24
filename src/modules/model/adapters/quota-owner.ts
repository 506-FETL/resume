import supabase from '@/lib/transport/supabase/client'

export function watchQuotaOwner(onChange: (owner: string | null) => void) {
  return supabase.auth.onAuthStateChange((_event, session) =>
    onChange(session?.user?.id ?? null),
  )
}
