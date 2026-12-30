import { useCurrentResumeStore } from '@/modules/resume/store'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import useUserStore from '@/modules/identity/store'

export function captureResumeAccount() {
  const ownerId = useUserStore.getState().currentUser?.id

  return {
    ownerId,
    current: () => useUserStore.getState().currentUser?.id === ownerId,
  }
}

export function openDocument(id: string, type: ResumeType) {
  useCurrentResumeStore.getState().setCurrentResume(id, type)
}

export { applyResumeFieldToDocument as writeField } from '@/modules/resume/store'
