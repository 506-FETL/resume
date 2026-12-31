import { useCurrentResumeStore } from '@/modules/resume/store'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'

export function openDocument(id: string, type: ResumeType) {
  useCurrentResumeStore.getState().setCurrentResume(id, type)
}

export { applyResumeFieldToDocument as writeField } from '@/modules/resume/store'
