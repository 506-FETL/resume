import {
  useCurrentResumeStore,
  useResumeStore,
  applyResumeFieldToDocument,
} from '@/store/resume'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import useUserStore from '@/store/user'

export function captureResumeAccount() {
  const { currentUser, accountRevision } = useUserStore.getState()

  return {
    ownerId: currentUser?.id,
    accountRevision,
    current: () => useUserStore.getState().accountRevision === accountRevision,
  }
}

export function openDocument(id: string, type: ResumeType) {
  useCurrentResumeStore.getState().setCurrentResume(id, type)
}

export function closeIfCurrent(id: string) {
  const current = useCurrentResumeStore.getState()

  if (current.resumeId === id) current.clearCurrentResume()
}

export function documentField(key: (typeof FORM_DATA_KEYS)[number]) {
  const {
    currentResumeId,
    pendingChanges,
    syncError,
    [key]: value,
  } = useResumeStore.getState()

  return { currentResumeId, pendingChanges, syncError, value }
}

export const writeField = applyResumeFieldToDocument
