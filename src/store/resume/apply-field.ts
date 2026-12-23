import type { FormDataMap } from '../../modules/resume/contracts/fields'
import isEqual from 'lodash/isEqual'
import { accountIdentity } from '@/composition/identity/account'
import useResumeStore from './form'

// 助手、画布调用时编辑器可能没有挂载，不能把空文档或协作者的只读保存当作成功。
export async function applyResumeFieldToDocument<K extends keyof FormDataMap>(
  resumeId: string,
  sectionKey: K,
  value: Partial<FormDataMap[K]>,
): Promise<void> {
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

  // 写入已提交但回执丢失时，重试相同修改必须保留原来的 Automerge heads。
  const matches = (section: object | undefined) =>
    isEqual(section, { ...section, ...value })

  const retry =
    target.pendingChanges &&
    matches(target[sectionKey]) &&
    (offline || matches(doc?.[sectionKey]))

  if (!retry) target.updateForm(sectionKey, value)

  const updated = useResumeStore.getState()

  if ((!retry && updated.syncError) || !updated.pendingChanges)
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
}
