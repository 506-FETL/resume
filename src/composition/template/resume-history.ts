import { bindResumeHistoryRestore } from '@/composition/resume/history/commands'
import { bindResumeHistoryReads } from '@/composition/resume/history/versions'
import { resolveTemplateBinding } from './lazy-defaults'

export const restoreResumeHistoryVersion = bindResumeHistoryRestore(
  resolveTemplateBinding,
)

export const { getResumeHistoryResume, getResumeHistoryVersionSnapshot } =
  bindResumeHistoryReads(resolveTemplateBinding)
