import { useEffect, useState } from 'react'
import useAtsStore from '../store'

export function useReviewSource() {
  const id = useAtsStore((s) => s.selectedResumeId)
  const type = useAtsStore((s) => s.selectedResumeType)
  const revision = useAtsStore((s) => s.selectedResumeRevision)

  const version = useAtsStore((s) =>
    s.selectedResumeOption?.resume_id === id
      ? (s.selectedResumeOption.updated_at ?? '')
      : '',
  )

  const context = useAtsStore((s) => s.advancedToolResumeContext)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!id || !type) return

    let active = true

    setFailed(false)

    useAtsStore
      .getState()
      .loadAdvancedToolContext(version)
      .catch(() => {
        if (active) setFailed(true)
      })

    return () => {
      active = false
    }
  }, [id, type, version, revision, attempt])

  const current =
    context?.resumeId === id && context?.resumeType === type ? context : null

  return {
    context: current,
    failed,
    retry: () => setAttempt((n) => n + 1),
  }
}
