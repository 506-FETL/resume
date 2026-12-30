import { create } from 'zustand'
import type { SubmissionDraft } from '@/modules/tracker/application/commands/submission-session'
import type { SubmissionTarget } from '@/modules/tracker/contracts/submissions'
import type { openSubmission } from '@/modules/tracker/flows/submission'
import { subscribeTrackerAccountScope } from '@/modules/tracker/store/account-scope'
import type { TrackerOption } from '../lib/use-tracker-options'

export type FormDraft = Omit<SubmissionDraft, 'versionId'> & {
  pickedName: string
  version?: TrackerOption
}

type PendingSubmission = {
  target: SubmissionTarget
  session: ReturnType<typeof openSubmission>
  draft: FormDraft
  message: string
}

// 一个岗位只有一份主投递。未确认的请求和原件只留在当前账号的内存中。
export const usePendingSubmissions = create<
  Record<string, PendingSubmission | undefined>
>(() => ({}))

subscribeTrackerAccountScope(() => usePendingSubmissions.setState({}, true))
