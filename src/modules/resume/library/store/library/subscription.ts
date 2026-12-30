import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { subscribeToResumeConfigUpdates } from '@/modules/resume/adapters/supabase/library-events'
import { resumeVersion } from '../listing/queries'
import library from '..'
import { cachedResume, invalidateLibrary } from './queries'
import { backgroundFailure } from '@/lib/diagnostics'

export function subscribeToLibrary(owner: string) {
  let connected = false

  const subscription = subscribeToResumeConfigUpdates(
    (event) => {
      const state = library.getState()

      if (event.eventType === 'DELETE') {
        if (
          event.old.resume_id &&
          state._localDeletingIds.has(event.old.resume_id)
        )
          return
      } else {
        const { resume_id, updated_at } = event.new

        if (state.syncingIds.has(resume_id)) return

        const item = cachedResume(owner, resume_id)

        if (
          updated_at &&
          resumeVersion(item?.updated_at) === resumeVersion(updated_at)
        )
          return
      }

      client.invalidateQueries(
        { queryKey: ['resume-library'] },
        { cancelRefetch: false },
      )
    },
    (status) => {
      if (status !== 'SUBSCRIBED') return
      if (connected) invalidateLibrary()

      connected = true
    },
    owner,
  ).catch(backgroundFailure.request)

  return () => {
    subscription.then((stop) => stop?.()).catch(backgroundFailure.request)
  }
}
