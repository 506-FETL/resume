import { sha256Hex } from '../../../../../supabase/functions/shared/resume-comment-core.ts'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type {
  TransferInsertStage,
  TransferMode,
} from '@/modules/resume/contracts/offline-record'
import type {
  ContentEvidence,
  PreparationRecord,
} from '../../domain/preparation/types'
import {
  preparationDatabase as database,
  preparationScope,
} from '@/lib/data/preparation-database'

import { recordKey, notifyPreparationChange } from './storage'

interface TransferReservation {
  targetId: string
  attemptId?: string
  mayInsert?: boolean
  confirmed?: boolean
  copied?: boolean
  sourceDigest?: string
}

function migrationKey(id: string, owner: string) {
  return `migration:${preparationScope(owner)}:${id}`
}

/** 上传前只预留本账户的目标。父稿只能复用成功核对过的映射。 */
export async function prepareOfflineTransfer(
  resumeId: string,
  ownerId: string,
  parentId?: string | null,
  assertCurrent?: () => void,
) {
  const db = await database()
  const key = migrationKey(resumeId, ownerId)
  const tx = db.transaction('drafts', 'readwrite')
  const store = tx.store

  const sources = [recordKey(resumeId, null), recordKey(resumeId, ownerId)]

  const [, { targetId, parentTargetId, mode }] = await Promise.all([
    tx.done,
    reserve(),
  ])

  async function reserve() {
    const [stored, parent]: [
      string | TransferReservation | undefined,
      TransferReservation | undefined,
    ] = await Promise.all([
      store.get(key),
      parentId && isOfflineResumeId(parentId)
        ? store.get(migrationKey(parentId, ownerId))
        : undefined,
    ])

    const previous = typeof stored === 'string' ? { targetId: stored } : stored
    const targetId = previous?.targetId ?? crypto.randomUUID()

    const parentTargetId =
      parentId && !isOfflineResumeId(parentId)
        ? parentId
        : parent?.confirmed || parent?.copied
          ? parent.targetId
          : undefined

    assertCurrent?.()

    if (!previous || typeof stored === 'string')
      await store.put({ targetId, mayInsert: !previous }, key)

    // 只有明确未提交的预留可以再次插入。旧预留仅有 ID，按已发出处理。
    const mode: TransferMode = !previous
      ? 'create'
      : previous.mayInsert && !previous.confirmed && !previous.copied
        ? 'retry'
        : 'existing'

    return { targetId, parentTargetId, mode }
  }

  const readSources = (records: {
    get(key: string): Promise<PreparationRecord | undefined>
  }) => Promise.all(sources.map((id) => records.get(id)))

  const attemptId = crypto.randomUUID()

  async function updateReservation(stage: TransferInsertStage) {
    const ack = db.transaction('drafts', 'readwrite')

    await Promise.all([ack.done, update()])

    async function update() {
      const record: TransferReservation | undefined = await ack.store.get(key)

      if (record?.targetId !== targetId)
        throw new Error('同步目标已变化，请重新核对')

      // 即使切号或进入编辑，也只能撤回这一笔确定未写入的发送标记。
      if (stage === 'rejected') {
        if (record.attemptId !== attemptId) return
      } else assertCurrent?.()

      if (
        stage === 'sending' &&
        (mode === 'existing' ||
          !record.mayInsert ||
          record.confirmed ||
          record.copied)
      )
        throw new Error('请核对上次上传结果')
      if (record.confirmed || record.copied) return

      await ack.store.put(
        {
          ...record,
          attemptId: stage === 'sending' ? attemptId : undefined,
          mayInsert: stage === 'rejected',
        },
        key,
      )
    }
  }

  return {
    targetId,
    parentTargetId,
    mode,
    recordInsert: updateReservation,
    async copyPreparation(inherited: ContentEvidence[]) {
      const copy = db.transaction(['drafts', 'records'], 'readwrite')
      const mappings = copy.objectStore('drafts')
      const records = copy.objectStore('records')
      const targetKey = recordKey(targetId, ownerId)

      // 请求被中止时，事务本身也会拒绝。两条错误通道必须同时订阅。
      const [, changed] = await Promise.all([copy.done, merge()])

      if (changed) notifyPreparationChange()

      async function merge() {
        const mapping: TransferReservation | undefined = await mappings.get(key)

        if (mapping?.targetId !== targetId)
          throw new Error('同步目标已变化，请重新核对')

        const original = await readSources(records)

        // 只有清理失败后再次同步才需要对比来源，保留旧预留的摘要格式。
        const sourceDigest =
          mapping.sourceDigest || original.some(Boolean) || inherited.length
            ? sha256Hex(JSON.stringify([original, inherited]))
            : undefined

        if (mapping.copied) {
          if (mapping.sourceDigest !== sourceDigest)
            throw new Error('本地检查记录已变化，请核对两份简历')

          return false
        }

        const [guest, owned] = original

        const existing: PreparationRecord | undefined =
          await records.get(targetKey)

        const merged: PreparationRecord = {
          ...guest,
          ...owned,
          ...existing,
          evidence: [
            ...new Map(
              [
                ...(guest?.evidence ?? []),
                ...inherited,
                ...(owned?.evidence ?? []),
                ...(existing?.evidence ?? []),
              ].map((item) => [item.id, item]),
            ).values(),
          ],
          resolutions: {
            ...guest?.resolutions,
            ...owned?.resolutions,
            ...existing?.resolutions,
          },
        }

        // 记录和完成标记同事务提交。若只剩本地清理，重试不能复活用户已撤销的确认。
        assertCurrent?.()

        // 第一次写入若中止，后续请求可能同步抛错，必须先接住第一笔的拒绝。
        await records.put(merged, targetKey)
        await mappings.put({ targetId, copied: true, sourceDigest }, key)

        return true
      }
    },
  }
}
