import { useQuery } from '@tanstack/react-query'
import { listRecentResumeOptions } from '@/modules/resume/adapters/supabase/preview-options'
import { getOfflineResumeOptions } from '@/modules/resume/adapters/indexeddb/options'
import { listAssistantJobOverviews } from '@/modules/tracker/adapters/jobs-service'
import useUserStore from '@/modules/identity/store'
import type { ComposerContextResult, ComposerReferenceState } from '../../types'
import { resumeKey, jobsKey } from '../canvas/canvas-resources'

async function loadResumes(owner: string | undefined) {
  const limit = 20

  const cloud = owner ? await listRecentResumeOptions(owner, limit) : []

  const local =
    cloud.length < limit
      ? await getOfflineResumeOptions(limit - cloud.length)
      : []

  return [...cloud, ...local].map((resume) => ({
    resumeId: resume.resume_id,
    name: resume.display_name ?? '未命名简历',
  }))
}

async function loadJobs() {
  const rows = await listAssistantJobOverviews(20)

  return rows.map(({ id, company, position }) => ({ id, company, position }))
}

function useReferenceOptions<T>(
  open: boolean,
  queryKey: readonly unknown[],
  queryFn: () => Promise<T[]>,
) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey,
    queryFn,
    enabled: open,
  })

  const view: ComposerReferenceState<T> = {
    items: data ?? [],
    status: error ? 'error' : isPending ? (open ? 'loading' : 'idle') : 'ready',
  }

  return { view, retry: refetch }
}

export function useComposerContext(open: boolean): ComposerContextResult {
  const authStatus = useUserStore((state) => state.authStatus)
  const owner = useUserStore((state) => state.currentUser?.id)
  const active = open && authStatus !== 'unknown'

  const resumes = useReferenceOptions(
    active,
    [...resumeKey, owner, 'options'],
    () => loadResumes(owner),
  )

  const jobs = useReferenceOptions(
    active,
    [...jobsKey, owner, 'options'],
    loadJobs,
  )

  return {
    resumes: resumes.view,
    jobs: jobs.view,
    retryResumes: resumes.retry,
    retryJobs: jobs.retry,
  }
}
