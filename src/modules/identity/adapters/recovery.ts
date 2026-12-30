import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { isolatedAuth } from './supabase/isolated-auth'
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
  const auth = isolatedAuth('recovery')

  try {
    const { data, error } = await auth.setSession(identity.session)

    if (error || data.user?.id !== identity.userId)
      throw new Error(INVALID_RECOVERY_MESSAGE)

    const { error: updateError } = await auth.updateUser({ password })

    if (updateError) throw updateError
  } finally {
    await auth.stopAutoRefresh()
  }
}
