import { snapshotQuery } from '@/modules/template/application/history-snapshot'
import { useRef, useState } from 'react'
import { createResumeSnapshotHash } from '@/modules/resume/adapters/history/snapshot-hash'
import type {
  ResumeHistoryVersionListItem,
  ResumeSnapshot,
} from '@/modules/resume/contracts/history'
import type {
  RestoreSelection,
  RestoreStrategy,
  VersionMetadataDraft,
} from '../types'
import { refreshQueries } from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import {
  createResumeHistoryVersion,
  deleteResumeHistoryVersion,
  updateResumeHistoryVersion,
} from '@/modules/resume/adapters/history/commands'
import { restoreResumeHistoryVersion } from '@/modules/template/application/resume-history'
import { toast } from 'sonner'
import {
  normalizeHistoryVersion,
  normalizeHistoryVersionListItem,
  isMetadataDraftDirty,
  toVersionMutationPayload,
} from '../utils'
import { buildHistoryResumeOption } from '../utils/versions'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { currentQuery } from './queries'

export function useVersionActions(
  owner: string,
  resumeId: string,
  latestHash?: string | null,
) {
  const [busy, setBusy] = useState<'save' | 'edit' | 'restore' | number | null>(
    null,
  )

  const saveRequestRef = useRef<{ key: string; id: string } | null>(null)
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)

  const [selected, setSelected] = useState<ResumeHistoryVersionListItem | null>(
    null,
  )

  const current = currentQuery(owner, resumeId)

  function checkOwner(id = owner) {
    if (owner !== id || useUserStore.getState().currentUser?.id !== owner)
      throw new Error('登录账号已变化，请重新选择简历')
  }

  function cacheVersion(
    created: ResumeHistoryVersionListItem & { snapshot: ResumeSnapshot },
  ) {
    const { snapshot, ...row } = created

    client.setQueryData(
      snapshotQuery(owner, resumeId, row.id).queryKey,
      snapshot,
    )

    return row
  }

  async function submit<T>(
    action: NonNullable<typeof busy>,
    run: () => Promise<T>,
  ) {
    if (!owner || !resumeId || busy !== null) return null

    setBusy(action)

    try {
      checkOwner()

      const result = await run()

      if (result) {
        client.removeQueries({
          queryKey: ['history-options', 'versions', resumeId],
        })

        client.removeQueries({
          queryKey: ['history', 'neighbor', owner, resumeId],
        })

        await refreshQueries({
          queryKey: ['history', 'pages', owner, resumeId],
        })
      }

      return result
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : '版本操作失败，请重试',
      )

      return null
    } finally {
      setBusy(null)
    }
  }

  return {
    saveDialogOpen,
    setSaveDialogOpen,
    selected,
    setSelected,
    savingCurrent: busy === 'save',
    savingMetadata: busy === 'edit',
    restoring: busy === 'restore',
    deletingVersionId: typeof busy === 'number' ? busy : null,
    saveCurrentVersion: (draft: VersionMetadataDraft) =>
      submit('save', async () => {
        const resume = client.getQueryData(current.queryKey)

        if (!resume) throw new Error('请先重新加载当前简历')
        if (latestHash && resume.contentHash === latestHash) {
          toast.info('内容没有变化，已是最新版本')

          return null
        }

        const key = JSON.stringify([resumeId, resume.updatedAt, draft])

        if (saveRequestRef.current?.key !== key)
          saveRequestRef.current = { key, id: crypto.randomUUID() }

        const { replayed, ...saved } = await createResumeHistoryVersion(
          {
            resume_id: resumeId,
            operation_id: saveRequestRef.current.id,
            ...toVersionMutationPayload(draft),
            source_type: 'manual',
            snapshot: resume.snapshot,
            content_hash: resume.contentHash,
            base_updated_at: resume.updatedAt,
          },
          checkOwner,
        )

        saveRequestRef.current = null
        setSaveDialogOpen(false)

        if (replayed) {
          toast.info('此前已保存该版本，正在刷新历史记录')
          await client.invalidateQueries(current)

          return normalizeHistoryVersionListItem(saved)
        }

        toast.success('当前版本已保存')

        return cacheVersion({
          ...normalizeHistoryVersionListItem(saved),
          snapshot: resume.snapshot,
        })
      }),
    updateVersionMetadata: (
      original: ResumeHistoryVersionListItem,
      draft: VersionMetadataDraft,
    ) => {
      if (!isMetadataDraftDirty(draft, original)) return original

      return submit('edit', async () => {
        const row = normalizeHistoryVersionListItem(
          await updateResumeHistoryVersion(
            resumeId,
            original,
            toVersionMutationPayload(draft),
          ),
        )

        setSelected(row)
        toast.success('版本信息已更新')

        return row
      })
    },
    restoreVersion: (selection: RestoreSelection, strategy: RestoreStrategy) =>
      submit('restore', async () => {
        const resume = client.getQueryData(current.queryKey)

        if (
          !resume ||
          selection.resumeId !== resumeId ||
          selection.revision !== resume.updatedAt
        )
          throw new Error('简历已变化，请重新确认')

        const intent = {
          ownerId: owner,
          resumeId,
          currentUpdatedAt: selection.revision,
          operationId: selection.operationId,
          targetVersion: { id: selection.versionId },
        }

        const receipt = await restoreResumeHistoryVersion(
          strategy === 'with_backup'
            ? {
                ...intent,
                strategy,
                currentSnapshot: resume.snapshot,
              }
            : { ...intent, strategy },
          checkOwner,
        )

        if (receipt.status === 'rejected') throw new Error(receipt.message)
        if (receipt.status === 'unconfirmed') throw receipt.error
        if (receipt.status === 'replayed') {
          toast.info('此前已完成恢复，正在重新读取最新简历')
          await client.invalidateQueries(current)
          setSelected(null)

          return true
        }

        const restored = normalizeHistoryVersion(receipt.restored)

        client.setQueryData(current.queryKey, {
          ...buildHistoryResumeOption(receipt.current),
          snapshot: restored.snapshot,
          contentHash:
            restored.content_hash ??
            (await createResumeSnapshotHash(restored.snapshot)),
        })

        if (receipt.backup)
          cacheVersion(normalizeHistoryVersion(receipt.backup))

        setSelected(cacheVersion(restored))
        toast.success('已恢复至所选版本')

        return true
      }),
    deleteVersion: (target: ResumeHistoryVersionListItem) =>
      submit(target.id, async () => {
        await deleteResumeHistoryVersion({
          ownerId: owner,
          resumeId,
          versionId: target.id,
        })

        client.removeQueries(snapshotQuery(owner, resumeId, target.id))
        setSelected(null)
        toast.success('已删除 V' + target.version_no)

        return true
      }),
  }
}
