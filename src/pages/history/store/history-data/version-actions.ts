import {
  acknowledgeResumeRestores,
  createResumeHistoryVersion,
  deleteResumeHistoryVersion,
  updateResumeHistoryVersion,
} from '@/composition/resume/history/commands'
import { restoreResumeHistoryVersion } from '@/composition/template/resume-history'
import type { ResumeHistoryVersionRecord } from '@/modules/resume/contracts/history'
import { toast } from 'sonner'
import {
  normalizeHistoryVersion,
  normalizeHistoryVersionListItem,
  isMetadataDraftDirty,
  toVersionMutationPayload,
} from '../../utils'
import { buildHistoryResumeOption } from '../../utils/versions'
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
  function addCreatedVersion(created: ResumeHistoryVersionRecord) {
    const { snapshot, ...version } = created

    set((state) => ({
      snapshotCache: { ...state.snapshotCache, [version.id]: snapshot },
    }))

    reconcileVersion(runtime, set, get, { after: version, latest: version })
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

        const created = normalizeHistoryVersion(
          await createResumeHistoryVersion({
            resume_id: resumeId,
            ...toVersionMutationPayload(draft),
            source_type: 'manual',
            snapshot: currentResume.snapshot,
            content_hash: nextHash,
            base_updated_at: currentResume.updatedAt,
          }),
        )

        if (!isCurrent(runtime, get, generation, resumeId)) return null

        addCreatedVersion(created)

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
          after: updated,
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

      if (
        !ownerId ||
        !resumeId ||
        !currentResume ||
        !targetVersion ||
        !current() ||
        currentResume.updatedAt !== revision ||
        targetVersion.updated_at !== selection.targetRevision ||
        get().currentResumeLoading ||
        get().currentResumeError
      ) {
        toast.error('当前简历或版本已变化，请关闭弹窗后重新核对')

        return null
      }

      set({ restoring: true })

      try {
        const receipt = await restoreResumeHistoryVersion(
          {
            ownerId,
            operationId,
            resumeId,
            targetVersion,
            currentUpdatedAt: revision,
            ...(strategy === 'with_backup'
              ? {
                  strategy,
                  currentSnapshot: currentResume.snapshot,
                  currentContentHash: currentResume.contentHash,
                }
              : { strategy }),
          },
          () => {
            if (!current())
              throw new Error('账号或简历已切换，请重新核对恢复记录')
          },
        )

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

        if (receipt.backup)
          addCreatedVersion(normalizeHistoryVersion(receipt.backup))

        set({
          currentResume: {
            ...buildHistoryResumeOption(receipt.current),
            snapshot: restored.snapshot,
            contentHash: receipt.contentHash,
          },
        })

        addCreatedVersion(restored)
        toast.success('已恢复至所选版本')

        acknowledgeResumeRestores(ownerId, resumeId, [operationId]).catch(
          () => undefined,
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

        runtime.snapshotRequests.delete(versionId)

        const snapshotCache = { ...get().snapshotCache }

        delete snapshotCache[versionId]

        set({ snapshotCache })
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
