import {
  bindResumeHistoryRestore,
  bindResumeHistoryReads,
} from '@/composition/resume/history/commands'
import { resolveTemplateBinding } from './lazy-defaults'

export const restoreResumeHistoryVersion = bindResumeHistoryRestore(
  resolveTemplateBinding,
)

export const { getResumeHistoryResume, getResumeHistoryVersionSnapshot } =
  bindResumeHistoryReads(resolveTemplateBinding)
