import { getAccessibleResumeSection } from '@/modules/resume/flows/access'
import {
  planSectionChange,
  type SectionChange,
} from '@/modules/resume/domain/section-change'
import { normalizeResumeSection } from '@/modules/resume/contracts/schema/normalize'
import {
  useCurrentResumeStore,
  useResumeStore,
  applyResumeFieldToDocument,
} from '@/modules/resume/store'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import useUserStore from '@/modules/identity/store'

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

export function documentField(key: (typeof FORM_DATA_KEYS)[number]) {
  const {
    currentResumeId,
    pendingChanges,
    syncError,
    [key]: value,
  } = useResumeStore.getState()

  return { currentResumeId, pendingChanges, syncError, value }
}

export async function writeField(
  id: string,
  key: (typeof FORM_DATA_KEYS)[number],
  change: SectionChange,
) {
  const account = captureResumeAccount()
  const result = await applyResumeFieldToDocument(id, key, change)

  if (result.written) return

  // 当前编辑器恰好等于目标值也可能只是旧缓存，不能据此把历史标为已撤销。
  if (!account.current()) throw new Error('账号已切换，请重新核对简历。')

  const stored = await getAccessibleResumeSection(id, key)

  if (
    !account.current() ||
    planSectionChange(key, change, normalizeResumeSection(key, stored[key]))
      .changed
  )
    throw new Error('简历已在别处更新，请重新打开后核对。')
}
