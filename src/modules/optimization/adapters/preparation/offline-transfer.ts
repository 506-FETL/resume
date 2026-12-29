import { sha256Hex } from '../../../../../supabase/functions/shared/resume-comment-core.ts'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { TransferInsertStage } from '@/modules/resume/contracts/offline-record'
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

  const [, { targetId, parentTargetId, requireExisting }] = await Promise.all([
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

    return {
      targetId,
      parentTargetId,
      // 旧预留只有 ID，不能区分从未写入与写入后被删除。缺少明确凭据时只读核对。
      requireExisting:
        !!previous &&
        (previous.mayInsert !== true ||
          !!previous.confirmed ||
          !!previous.copied),
    }
  }

  // 旧窗口不会写额外的版本键。按实际来源生成摘要，预留中不再存一份用户正文。
  function checkSource(
    mapping: TransferReservation | undefined,
    digest: string,
  ) {
    if (
      mapping?.targetId !== targetId ||
      !mapping.copied ||
      mapping.sourceDigest !== digest
    )
      throw new Error('本地检查记录已变化，请核对两份简历')
  }

  const readSources = (records: {
    get(key: string): Promise<PreparationRecord | undefined>
  }) => Promise.all(sources.map((id) => records.get(id)))

  let inheritedEvidence: ContentEvidence[] = []

  const digest = (records: (PreparationRecord | undefined)[]) =>
    sha256Hex(JSON.stringify([records, inheritedEvidence]))

  const attemptId = crypto.randomUUID()

  async function updateReservation(stage: TransferInsertStage | 'confirmed') {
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
        (requireExisting ||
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
          confirmed: stage === 'confirmed',
        },
        key,
      )
    }
  }

  return {
    targetId,
    parentTargetId,
    requireExisting,
    async verifyPreparation() {
      const read = db.transaction(['drafts', 'records'])

      const [, mapping, original] = await Promise.all([
        read.done,
        read.objectStore('drafts').get(key),
        readSources(read.objectStore('records')),
      ])

      checkSource(mapping, digest(original))
      assertCurrent?.()
    },
    recordInsert: (stage: TransferInsertStage) => updateReservation(stage),
    markConfirmed: () => updateReservation('confirmed'),
    async copyPreparation(inherited: ContentEvidence[]) {
      inheritedEvidence = inherited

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
        const sourceDigest = digest(original)

        if (mapping.copied) {
          checkSource(mapping, sourceDigest)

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
        await mappings.put({ ...mapping, copied: true, sourceDigest }, key)

        return true
      }
    },
  }
}
