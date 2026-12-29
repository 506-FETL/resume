import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'
import { prepareHistoryTarget } from '@/routes/resume/history'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import useHistoryStore from '../store'
import { useResumeOptions } from '../store/options'

export function useActiveHistoryResumeId() {
  const owner = useUserStore((state) => state.currentUser?.id)
  const currentId = useCurrentResumeStore((state) => state.resumeId)
  const id = isCloudResumeId(currentId) ? currentId : null
  const [params] = useSearchParams()
  const jobId = params.get('jobId') || null

  const missing = useHistoryStore(
    (state) => state.resumeId === id && state.currentResumeMissing,
  )

  const activeResumeId = missing ? null : id
  const { items, ready, error, retry } = useResumeOptions(!activeResumeId)
  const hasOptions = items.length > 0

  useEffect(() => {
    if (owner) prepareHistoryTarget(owner, jobId, id)
  }, [owner, jobId, id])

  return {
    activeResumeId,
    hasOptions,
    loading: !activeResumeId && !ready && !hasOptions && !error,
    error: hasOptions ? null : error,
    reload: () => retry(),
  }
}
