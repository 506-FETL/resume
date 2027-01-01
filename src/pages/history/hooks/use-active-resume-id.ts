import { useResumeOptions } from '../store/options'

export function useActiveHistoryResumeId(activeResumeId: string | null) {
  const { items, ready, error, retry } = useResumeOptions(!activeResumeId)
  const hasOptions = items.length > 0

  return {
    activeResumeId,
    hasOptions,
    loading: !activeResumeId && !ready && !hasOptions && !error,
    error: hasOptions ? null : error,
    reload: () => retry(),
  }
}
