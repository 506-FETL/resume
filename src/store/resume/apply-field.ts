import {
  planSectionChange,
  type SectionChange,
} from '@/modules/resume/domain/section-change'
import { planRemoteFormSync } from '@/modules/resume/application/document/form-remote-sync'
import { classifyLeaf } from '@/modules/resume/application/document/classify-leaf'
import { buildWriteOps } from '@/modules/resume/application/document/write-plan'
import { normalizeResumeSection } from '@/modules/resume/contracts/schema/normalize'
import type { FormDataMap } from '../../modules/resume/contracts/fields'
import isEqual from 'lodash/isEqual'
import { accountIdentity } from '@/modules/identity/adapters/account'
import useResumeStore from './form'

// 助手、画布调用时编辑器可能没有挂载，不能把空文档或协作者的只读保存当作成功。
export async function applyResumeFieldToDocument<K extends keyof FormDataMap>(
  resumeId: string,
  sectionKey: K,
  change: SectionChange,
) {
  const initial = useResumeStore.getState()
  const { accountRevision } = accountIdentity.getState()

  if (initial.currentResumeId !== resumeId)
    await initial.loadResumeData(resumeId)

  const target = useResumeStore.getState()

  if (
    accountIdentity.getState().accountRevision !== accountRevision ||
    target.currentResumeId !== resumeId
  )
    throw new Error('账号或简历已切换，请重新确认修改')

  const offline = target.mode === 'offline'
  const doc = target.docHandle?.doc()

  if (
    !target.isInitialized ||
    (!offline && (!target.docManager?.canPersist() || !doc))
  )
    throw new Error('简历尚未就绪，请重新打开后再修改')

  const current = target[sectionKey]
  const { proposed, changed } = planSectionChange(sectionKey, change, current)

  if (
    doc &&
    !isEqual(normalizeResumeSection(sectionKey, doc[sectionKey]), current)
  )
    throw new Error('协作内容已变化，请核对最新简历后重试。')

  // 重放已经应用的修改时保留原来的文档版本，只等待尚未确认的保存。
  if (!changed && !target.pendingChanges) {
    if (target.syncError) throw new Error(target.syncError)

    return { written: false }
  }

  if (changed) {
    const plan = planRemoteFormSync(
      current,
      proposed,
      [],
      ['photo'],
      sectionKey,
    )

    target.updateFormFields(
      sectionKey,
      proposed,
      buildWriteOps(plan, sectionKey, classifyLeaf),
    )
  }

  const updated = useResumeStore.getState()

  if ((changed && updated.syncError) || !updated.pendingChanges)
    throw new Error(updated.syncError ?? '简历修改未写入，请重试')

  // 手动保存按钮只更新编辑器状态，助手需要等待队列并向确认卡传播失败。
  await updated.flushPendingChanges()

  const saved = useResumeStore.getState()

  if (
    accountIdentity.getState().accountRevision !== accountRevision ||
    saved.currentResumeId !== resumeId ||
    saved.documentSessionId !== target.documentSessionId
  )
    throw new Error('账号或简历已切换，请核对保存结果')

  if (saved.syncError || saved.pendingChanges || !saved.isInitialized)
    throw new Error(saved.syncError ?? '未能确认简历已保存，请重试')

  if (planSectionChange(sectionKey, change, saved[sectionKey]).changed)
    throw new Error('保存期间简历发生变化，请核对当前内容。')

  return { written: true }
}
