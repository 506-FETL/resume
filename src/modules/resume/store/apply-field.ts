import {
  planSectionChange,
  type SectionChange,
} from '@/modules/resume/domain/section-change'
import type { FormDataMap } from '../contracts/fields'
import isEqual from 'es-toolkit/compat/isEqual'
import useResumeStore from './form'

// 助手、画布调用时编辑器可能没有挂载，不能把空文档或协作者的只读保存当作成功。
export async function applyResumeFieldToDocument<K extends keyof FormDataMap>(
  resumeId: string,
  sectionKey: K,
  change: SectionChange,
) {
  let target = useResumeStore.getState()

  if (target.currentResumeId !== resumeId) {
    await target.loadResumeData(resumeId)
    target = useResumeStore.getState()
  }

  if (
    target.currentResumeId !== resumeId ||
    !target.isInitialized ||
    (target.mode !== 'offline' &&
      (!target.docManager?.canPersist() || !target.docHandle?.doc()))
  )
    throw new Error('简历尚未就绪，请重新打开后再修改')

  const current = target[sectionKey]
  const { proposed, changed } = planSectionChange(sectionKey, change, current)

  if (changed) {
    const patch = Object.fromEntries(
      Object.entries(proposed).filter(
        ([key, value]) => !isEqual(current[key as keyof typeof current], value),
      ),
    )

    target.updateForm(sectionKey, patch as Partial<FormDataMap[K]>)
  } else if (!target.pendingChanges) {
    if (target.syncError) throw new Error(target.syncError)

    return { written: false }
  }

  // 写入失败后，确认卡可以只重试未落盘的保存。
  await target.flushPendingChanges()

  const saved = useResumeStore.getState()

  if (saved.documentSessionId !== target.documentSessionId)
    throw new Error('简历已切换，请核对保存结果')
  if (saved.syncError || saved.pendingChanges || !saved.isInitialized)
    throw new Error(saved.syncError ?? '未能确认简历已保存，请重试')

  return { written: true }
}
