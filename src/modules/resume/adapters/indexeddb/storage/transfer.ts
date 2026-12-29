import { resumeDeletionTarget } from '../../../contracts/deletion'
import type { TransferInsertStage } from '../../../contracts/offline-record'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import type { OfflineResumeRecord } from './database'
import { deleteOfflineResumes } from '../mutations'
import type { ReadOfflineResume } from '../queries'
import { TransferConflict, TransferRejected } from '../../../domain/transfer'

import { RENDER_FIELDS } from '../../../contracts/persisted-fields'
import {
  LEGACY_KEY_MAP,
  migrateOrder,
} from '../../../contracts/schema/legacy-fields'
import { conflictingValues, documentAliases } from './legacy-fields'

function renameFields(
  fields: Record<string, unknown>,
  names: Record<string, string>,
) {
  for (const [legacy, key] of Object.entries(names)) {
    if (!Object.hasOwn(fields, legacy)) continue

    if (conflictingValues(fields[legacy], fields[key]))
      throw new Error('新旧字段内容不同，已保留本地简历，请先核对')

    if (fields[key] === undefined) fields[key] = fields[legacy]

    delete fields[legacy]
  }
}

const documentFields = new Set<string>([...RENDER_FIELDS, 'templateBinding'])

// 只迁移存储键，不能用编辑器默认值或新条目 ID 替换旧稿中的实际内容。
function offlineTransferData(source: OfflineResumeRecord['data']) {
  const data = { ...source }

  renameFields(data, documentAliases)

  if (Object.keys(data).some((key) => !documentFields.has(key)))
    throw new Error('简历含有无法同步的字段，已保留本地简历')

  if (data.order != null) {
    if (
      !Array.isArray(data.order) ||
      data.order.some((key) => typeof key !== 'string')
    )
      throw new Error('栏目顺序无法识别，已保留本地简历')

    data.order = migrateOrder(data.order)
  }
  if (data.visibility != null) {
    if (
      typeof data.visibility !== 'object' ||
      Array.isArray(data.visibility) ||
      Object.values(data.visibility).some((value) => typeof value !== 'boolean')
    )
      throw new Error('栏目可见性无法识别，已保留本地简历')

    data.visibility = { ...data.visibility }
    renameFields(data.visibility, LEGACY_KEY_MAP)
  }

  return data
}

interface TransferTarget {
  targetId: string
  parentTargetId?: string
  requireExisting?: boolean
  recordInsert?: (stage: TransferInsertStage) => Promise<void>
  assertCurrent?: () => void
  markConfirmed?: () => Promise<void>
  copyPreparation(): Promise<void>
  verifyPreparation?(): Promise<void>
}

export type PrepareTarget = (
  resume: OfflineResumeRecord,
  ownerId: string,
) => Promise<TransferTarget>

export type OnSynced = (id: string, targetId: string) => void

type Upload = (
  resume: OfflineResumeRecord,
  target: TransferTarget,
  ownerId: string,
) => Promise<{ targetId: string; verifyBeforeCleanup(): Promise<void> }>

type TransferResult =
  | { id: string; status: 'missing' }
  | { id: string; status: 'deferred' }
  | { id: string; status: 'failed'; message: string }
  | { id: string; status: 'synced'; targetId: string }
  | {
      id: string
      status: 'unconfirmed' | 'cleanup-pending' | 'conflict'
      reason?: TransferConflict['reason']
      targetId: string
      message: string
    }

export async function migrateOfflineResumesToCloud(
  read: ReadOfflineResume,
  upload: Upload,
  prepareTarget: PrepareTarget,
  selectedIds: string[],
  expectedOwner?: string,
  onSynced?: OnSynced,
) {
  const ownerId = expectedOwner ?? (await readSessionOwner())?.id

  if (!ownerId) throw new Error('用户未登录，无法同步简历')

  const assertOwner = async () => {
    if ((await readSessionOwner())?.id !== ownerId)
      throw new Error('登录状态已改变，请使用发起同步时的账号重试')
  }

  await assertOwner()

  const selected = new Set(selectedIds)
  const pending = new Set(selected)
  const results = new Map<string, TransferResult>()

  const transfer = async (id: string): Promise<TransferResult> => {
    let targetId: string | undefined
    let confirmed = false

    try {
      await assertOwner()

      const resume = await read(id)

      if (!resume) return { id, status: 'missing' }
      if (resume.derived_status === 'generating')
        return { id, status: 'deferred' }

      const snapshot = JSON.stringify(resume)
      const data = offlineTransferData(resume.data)
      const parent = resume.parent_resume_id

      // 只沿选中的父链推进。未选父稿只能使用同账号之前已确认的映射。
      if (parent && pending.has(parent)) await visit(parent)

      const dependency = parent ? results.get(parent) : undefined

      if (parent && selected.has(parent) && !dependency)
        throw new Error('简历派生关系存在循环，请核对源简历')
      if (
        dependency &&
        dependency.status !== 'synced' &&
        dependency.status !== 'missing'
      )
        throw new Error('源简历尚未完成同步，已保留本地副本')

      await assertOwner()

      const target = await prepareTarget({ ...resume, data }, ownerId)

      if (
        parent &&
        (!target.parentTargetId ||
          (dependency?.status === 'synced' &&
            dependency.targetId !== target.parentTargetId))
      )
        throw new Error('尚未确认云端源简历，请先同步源简历')

      await assertOwner()
      target.assertCurrent?.()
      targetId = target.targetId

      const receipt = await upload(
        {
          ...resume,
          data,
          parent_resume_id: parent ? target.parentTargetId : null,
        },
        target,
        ownerId,
      )

      if (receipt.targetId !== targetId)
        throw new Error('同步目标不一致，请重试')

      confirmed = true
      await assertOwner()
      target.assertCurrent?.()
      await target.markConfirmed?.()
      target.assertCurrent?.()
      await target.copyPreparation()
      target.assertCurrent?.()
      await receipt.verifyBeforeCleanup()
      target.assertCurrent?.()
      await target.verifyPreparation?.()

      const [removal] = await deleteOfflineResumes({
        source: 'transfer',
        target: resumeDeletionTarget(resume),
        assertOwner,
        assertCurrent: target.assertCurrent,
        snapshot,
      })

      if (removal.status === 'busy')
        throw new Error('仍在生成简历副本，已保留本地简历，请稍后重试')
      if (removal.status !== 'removed')
        throw new Error('本地简历有新修改或不可用，请先核对云端副本')

      return { id, status: 'synced', targetId }
    } catch (error) {
      const message = error instanceof Error ? error.message : '同步失败'

      if (!targetId || error instanceof TransferRejected)
        return { id, status: 'failed', message }

      if (error instanceof TransferConflict)
        return {
          id,
          targetId,
          message,
          status: 'conflict',
          reason: error.reason,
        }

      return {
        id,
        targetId,
        message,
        status: confirmed ? 'cleanup-pending' : 'unconfirmed',
      }
    }
  }

  async function visit(id: string) {
    pending.delete(id)

    const result = await transfer(id)

    results.set(id, result)

    if (result.status === 'synced') onSynced?.(id, result.targetId)
  }

  for (const id of pending) await visit(id)

  return [...results.values()]
}
