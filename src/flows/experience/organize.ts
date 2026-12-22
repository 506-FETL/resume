import * as mapping from '@/modules/import/adapters/mapping'
import {
  createResumeOrganizer,
  needsImportHelp as needsHelp,
} from '@/modules/import/application/organize'
import supabase from '@/lib/transport/supabase/client'

export type { ImportStage } from '@/modules/import/application/organize'

export const needsImportHelp = needsHelp.bind(null, mapping.hasResumeContent)

export const organizeResumeText = createResumeOrganizer(
  mapping,
  async (normalized, ownerId, signal) => {
    const { data } = await supabase.auth.getSession()

    signal.throwIfAborted()

    if (!data.session || data.session.user.id !== ownerId) return null

    // Separate free endpoint: never reserves or updates the user's AI quota.
    return fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/resume-import`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ text: normalized }),
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
      },
    )
  },
)
