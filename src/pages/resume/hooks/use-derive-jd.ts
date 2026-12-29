import { useEffect, useState, useSyncExternalStore } from 'react'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { readOfflineResumeJobDescription } from '@/modules/resume/adapters/indexeddb/queries'
import {
  getTrackerAccountScope,
  subscribeTrackerAccountScope,
} from '@/modules/tracker/store/account-scope'

type JdState = {
  key: string
  text: string
  revision?: string
  loading: boolean
  error: string | null
}

export function useDeriveJd(resumeId: string | null, retryDraft = false) {
  const scope = useSyncExternalStore(
    subscribeTrackerAccountScope,
    getTrackerAccountScope,
    getTrackerAccountScope,
  )

  const [attempt, setAttempt] = useState(0)
  const key = JSON.stringify([scope.generation, resumeId, retryDraft, attempt])
  const [state, setState] = useState<JdState | null>(null)

  useEffect(() => {
    if (!resumeId) {
      setState(null)

      return
    }

    let active = true

    setState({ key, text: '', loading: true, error: null })

    const request = isOfflineResumeId(resumeId)
      ? readOfflineResumeJobDescription(resumeId)
      : import('@/modules/resume/adapters/supabase/cloud-reads').then(
          ({ readCloudResumeJobDescription }) =>
            readCloudResumeJobDescription(resumeId),
        )

    request
      .then((record) => {
        if (!active || scope !== getTrackerAccountScope()) return

        if (!record) throw new Error('未找到这份简历，请刷新后重试')
        if (
          retryDraft &&
          (typeof record.updated_at !== 'string' || !record.updated_at.trim())
        )
          throw new Error('未能确认草稿版本，请刷新后重试')

        setState({
          key,
          text: record.linked_jd_text ?? '',
          revision: record.updated_at ?? undefined,
          loading: false,
          error: null,
        })
      })
      .catch((error: unknown) => {
        if (!active || scope !== getTrackerAccountScope()) return

        setState({
          key,
          text: '',
          loading: false,
          error:
            error instanceof Error ? error.message : '职位描述加载失败，请重试',
        })
      })

    return () => {
      active = false
    }
  }, [resumeId, scope, key, retryDraft])

  const current = resumeId && state?.key === key ? state : null

  return {
    text: current?.text ?? '',
    retryDraft:
      retryDraft && resumeId && current?.revision
        ? { draftId: resumeId, revision: current.revision }
        : undefined,
    loading: Boolean(resumeId) && (current?.loading ?? true),
    error: current?.error ?? null,
    retry: () => setAttempt((value) => value + 1),
  }
}
