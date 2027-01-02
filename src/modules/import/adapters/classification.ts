import { connectionHeaders } from '@/modules/model/adapters/connections'
import supabase from '@/lib/transport/supabase/client'

export async function classifyResumeText(
  normalized: string,
  ownerId: string,
  signal: AbortSignal,
) {
  const { data } = await supabase.auth.getSession()

  signal.throwIfAborted()

  if (data.session?.user.id !== ownerId) return null

  // Separate free endpoint: never reserves or updates the user's AI quota.
  return fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/resume-import`,
    {
      method: 'POST',
      headers: {
        ...(await connectionHeaders(ownerId)),
        'Content-Type': 'application/json',
        Authorization: `Bearer ${data.session.access_token}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ text: normalized }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    },
  )
}
