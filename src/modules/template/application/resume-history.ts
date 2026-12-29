import {
  bindResumeHistoryRestore,
  bindResumeHistoryReads,
} from '@/modules/resume/adapters/history/commands'
import { resolveTemplateBinding } from './lazy-defaults'

export const restoreResumeHistoryVersion = bindResumeHistoryRestore(
  resolveTemplateBinding,
)

export const { getResumeHistoryResume, getResumeHistoryVersionSnapshot } =
  bindResumeHistoryReads(resolveTemplateBinding)
