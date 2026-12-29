import {
  acknowledgeResumeRestores,
  createResumeHistoryVersion,
  deleteResumeHistoryVersion,
  updateResumeHistoryVersion,
} from '@/modules/resume/adapters/history/commands'
import { restoreResumeHistoryVersion } from '@/modules/template/application/resume-history'
import type { ResumeHistoryVersionRecord } from '@/modules/resume/contracts/history'
import { toast } from 'sonner'
import {
  normalizeHistoryVersion,
  normalizeHistoryVersionListItem,
  isMetadataDraftDirty,
  toVersionMutationPayload,
} from '../../utils'
import { buildHistoryResumeOption } from '../../utils/versions'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { snapshotQuery } from './queries'
import { isCurrent } from './readers'
import { reconcileVersion } from './timeline-changes'
import type { Get, HistoryDataSlice, HistoryRuntime, Set } from './types'

export function createVersionActions(
  runtime: HistoryRuntime,
  set: Set,
  get: Get,
): Pick<
  HistoryDataSlice,
  | 'saveCurrentVersion'
  | 'updateVersionMetadata'
  | 'restoreVersion'
  | 'deleteVersion'
> {
  function cacheVersion(created: ResumeHistoryVersionRecord) {
    const { snapshot, ...version } = created

    const { resumeId, snapshotGeneration } = get()

    if (resumeId)
      client.setQueryData(
        snapshotQuery(resumeId, snapshotGeneration, version.id).queryKey,
        snapshot,
      )

    return version
  }

  return {
    async saveCurrentVersion(draft) {
      const { resumeId, currentResume, latestVersion, versionTotal } = get()

      if (
        !resumeId ||
        !currentResume ||
        !get().versionSummaryReady ||
        versionTotal === null ||
        (versionTotal > 0 && !latestVersion) ||
        get().savingCurrent ||
        get().currentResumeLoading ||
        get().currentResumeError
      )
        return null

      const generation = runtime.requestId

      set({ savingCurrent: true })

      try {
        const nextHash = currentResume.contentHash

        // 内容与最新版本完全一致 → 不重复保存
        if (
          latestVersion?.content_hash &&
          latestVersion.content_hash === nextHash
        ) {
          toast.info('内容没有变化，已是最新版本')

          return null
        }

        const { replayed, ...saved } = await createResumeHistoryVersion(
          {
            resume_id: resumeId,
            ...toVersionMutationPayload(draft),
            source_type: 'manual',
            snapshot: currentResume.snapshot,
            content_hash: nextHash,
            base_updated_at: currentResume.updatedAt,
          },
          (owner) => {
            if (
              owner !== runtime.accountId ||
              !isCurrent(runtime, get, generation, resumeId)
            )
              throw new Error('账号或简历已切换，请回到原账号核对版本')
          },
        )

        if (!isCurrent(runtime, get, generation, resumeId)) return null

        const created = normalizeHistoryVersion(saved)

        if (replayed) {
          toast.info('此前已保存该版本，正在刷新历史记录')
          set({ saveDialogOpen: false })
          await get().reload()

          return null
        }

        const latest = cacheVersion(created)

        reconcileVersion(runtime, set, get, { after: [latest], latest })

        toast.success('当前版本已保存')

        return created
      } catch (error) {
        if (!isCurrent(runtime, get, generation, resumeId)) return null

        toast.error(error instanceof Error ? error.message : '保存版本失败')

        return null
      } finally {
        if (isCurrent(runtime, get, generation, resumeId))
          set({ savingCurrent: false })
      }
    },
    async updateVersionMetadata(original, draft) {
      const versionId = original.id
      const versions = get().versions
      const targetVersion = versions.find((version) => version.id === versionId)

      if (!targetVersion) return null
      if (!isMetadataDraftDirty(draft, original)) return targetVersion

      const generation = runtime.requestId
      const resumeId = get().resumeId

      if (!resumeId) return null

      set({ savingMetadata: true })

      try {
        const updated = normalizeHistoryVersionListItem(
          await updateResumeHistoryVersion(
            resumeId,
            original,
            toVersionMutationPayload(draft),
          ),
        )

        if (!isCurrent(runtime, get, generation, resumeId)) return null

        reconcileVersion(runtime, set, get, {
          before: targetVersion,
          after: [updated],
        })

        toast.success('版本信息已更新')

        return updated
      } catch (error) {
        if (!isCurrent(runtime, get, generation, resumeId)) return null

        toast.error(error instanceof Error ? error.message : '更新版本信息失败')

        return null
      } finally {
        if (isCurrent(runtime, get, generation, resumeId))
          set({ savingMetadata: false })
      }
    },
    async restoreVersion(selection, strategy) {
      const { resumeId, currentResume, versions, restoring } = get()
      const { versionId, operationId, revision, generation } = selection
      const targetVersion = versions.find((version) => version.id === versionId)
      const ownerId = runtime.accountId

      if (restoring) return null

      const current = () =>
        runtime.accountId === ownerId &&
        isCurrent(runtime, get, generation, selection.resumeId)

      if (!ownerId || !resumeId || !current()) return null

      const intent = {
        ownerId,
        operationId,
        resumeId,
        currentUpdatedAt: revision,
        targetVersion: {
          id: versionId,
          version_no: selection.targetNo,
          updated_at: selection.targetRevision,
        },
      }

      set({ restoring: true })

      try {
        // 旧弹窗仍能核实原操作，但不能凭新的简历或新修订再次发起恢复。
        const request =
          !currentResume ||
          !targetVersion ||
          currentResume.updatedAt !== revision ||
          targetVersion.updated_at !== selection.targetRevision ||
          targetVersion.version_no !== selection.targetNo ||
          get().currentResumeLoading ||
          get().currentResumeError
            ? { ...intent, strategy, verificationOnly: true as const }
            : strategy === 'with_backup'
              ? {
                  ...intent,
                  strategy,
                  currentSnapshot: currentResume.snapshot,
                  currentContentHash: currentResume.contentHash,
                }
              : { ...intent, strategy }

        const receipt = await restoreResumeHistoryVersion(request, () => {
          if (!current())
            throw new Error('账号或简历已切换，请重新核对恢复记录')
        })

        if (!current()) return null

        if (receipt.status === 'rejected' || receipt.status === 'unconfirmed') {
          toast.error(
            receipt.status === 'rejected'
              ? receipt.message
              : receipt.error.message,
          )

          return null
        }

        if (
          receipt.status === 'replayed' ||
          get().currentResume?.updatedAt !== revision
        ) {
          toast.info('此前已完成恢复，正在重新读取最新简历')
          await get().reload()

          return null
        }

        const restored = normalizeHistoryVersion(receipt.restored)

        const latest = cacheVersion(restored)
        const after = [latest]

        if (receipt.backup)
          after.push(cacheVersion(normalizeHistoryVersion(receipt.backup)))

        set({
          currentResume: {
            ...buildHistoryResumeOption(receipt.current),
            snapshot: restored.snapshot,
            contentHash: receipt.contentHash,
          },
        })

        reconcileVersion(runtime, set, get, { after, latest })
        toast.success('已恢复至所选版本')

        acknowledgeResumeRestores(ownerId, resumeId, [operationId]).catch(() =>
          console.warn('恢复已完成，未能确认已读标记'),
        )

        return restored
      } catch (error) {
        if (!current()) return null

        toast.error(error instanceof Error ? error.message : '恢复版本失败')

        return null
      } finally {
        if (current()) set({ restoring: false })
      }
    },
    async deleteVersion(target, generation) {
      const { versionId, resumeId } = target

      if (
        !isCurrent(runtime, get, generation, resumeId) ||
        runtime.accountId !== target.ownerId ||
        get().deletingVersionId
      )
        return false

      const versions = get().versions
      const targetVersion = versions.find((version) => version.id === versionId)

      if (!targetVersion) return false

      set({ deletingVersionId: versionId })

      try {
        await deleteResumeHistoryVersion(target)

        if (!isCurrent(runtime, get, generation, resumeId)) return false

        client.removeQueries(snapshotQuery(resumeId, generation, versionId))
        reconcileVersion(runtime, set, get, { before: targetVersion })

        toast.success(`已删除 V${targetVersion.version_no}`)

        return true
      } catch (error) {
        if (!isCurrent(runtime, get, generation, resumeId)) return false

        toast.error(error instanceof Error ? error.message : '删除版本失败')

        return false
      } finally {
        if (isCurrent(runtime, get, generation, resumeId))
          set({ deletingVersionId: null })
      }
    },
  }
}
