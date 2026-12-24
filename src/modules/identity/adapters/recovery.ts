import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { createClient } from '@supabase/supabase-js'
import supabase from '@/lib/transport/supabase/client'
import { INVALID_RECOVERY_MESSAGE } from '../application/auth/recovery-message'

export interface RecoveryIdentity {
  userId: string
  sessionId: string
  session: Session
}

export const initializeRecovery = () => supabase.auth.initialize()

export function verifyRecoveryToken(tokenHash: string) {
  return supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
}

export function watchRecoverySession(
  listener: (event: AuthChangeEvent, session: Session | null) => void,
) {
  return supabase.auth.onAuthStateChange(listener)
}

export async function verifyRecoveryIdentity(
  verifiedToken?: string,
): Promise<RecoveryIdentity> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession()

  if (error || !session) throw new Error(INVALID_RECOVERY_MESSAGE)

  const { data, error: claimsError } = await supabase.auth.getClaims(
    session.access_token,
  )

  const claims = data?.claims

  if (
    claimsError ||
    !claims ||
    claims.sub !== session.user.id ||
    typeof claims.session_id !== 'string' ||
    (verifiedToken !== session.access_token &&
      !claims.amr?.some(
        (method) => typeof method !== 'string' && method.method === 'recovery',
      ))
  ) {
    throw new Error(INVALID_RECOVERY_MESSAGE)
  }

  const { data: latest, error: latestError } = await supabase.auth.getSession()

  if (latestError || latest.session?.access_token !== session.access_token)
    throw new Error(INVALID_RECOVERY_MESSAGE)

  return { userId: claims.sub, sessionId: claims.session_id, session }
}

export async function updateRecoveryPassword(
  identity: RecoveryIdentity,
  password: string,
) {
  // A private, non-persistent client binds the mutation to the verified recovery
  // tokens even if another tab signs in as a different user during this request.
  const client = createClient(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'password-recovery-submit',
      },
    },
  )

  try {
    const { data, error } = await client.auth.setSession(identity.session)

    if (error || data.user?.id !== identity.userId)
      throw new Error(INVALID_RECOVERY_MESSAGE)

    const { error: updateError } = await client.auth.updateUser({ password })

    if (updateError) throw updateError
  } finally {
    await client.auth.stopAutoRefresh()
  }
}
