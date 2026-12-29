import { createResumeSnapshotHash } from '@/modules/resume/adapters/history/snapshot-hash'
import { readCloudResumeRevision } from '@/modules/resume/adapters/supabase/cloud-reads'
import { resolveActiveResumeId } from '@/modules/assistant/flows/active-resume'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import {
  createResumeHistoryVersion,
  acknowledgeResumeRestores,
  deleteResumeHistoryVersion,
  prepareHistoryVersionDeletion,
} from '@/modules/resume/adapters/history/commands'
import { getFrozenVersionForRestore } from '@/modules/resume/adapters/history/queries/versions'
import {
  getResumeHistoryResume,
  restoreResumeHistoryVersion,
} from '@/modules/template/application/resume-history'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import { captureResumeAccount } from '../../document-actions'
import { requestConfirm } from '@/modules/assistant/flows/confirmation'
import { registerTool } from '@/modules/assistant/application/agent/tool-registry'

registerTool({
  name: 'save_current_resume_version',
  description:
    '把「当前正在编辑」的简历保存为一个历史版本快照。versionName/description 可选。仅当已在编辑器打开云端简历时可用。此操作需用户确认。',
  parameters: {
    type: 'object',
    properties: {
      versionName: { type: 'string', description: '版本名称（可选）' },
      description: { type: 'string', description: '版本说明（可选）' },
    },
    additionalProperties: false,
  },
  mode: 'write',
  policy: { scope: 'target-resume', confirmation: 'required' },
  execute: async (args, context) => {
    const resumeId = context?.target
      ? context.target.resumeId
      : resolveActiveResumeId()

    if (!resumeId)
      return {
        error:
          '当前对话还没有绑定简历。请先在本对话里用 open_resume 打开要保存版本的简历。',
      }
    if (isOfflineResumeId(resumeId))
      return { error: '本地简历暂不支持历史版本，请先同步到云端。' }

    const account = captureResumeAccount()

    if (
      !account.ownerId ||
      (context?.target && context.target.ownerId !== account.ownerId)
    )
      return { error: '账号已切换，请重新选择简历。' }

    const assertCurrent = (ownerId = account.ownerId) => {
      context?.signal?.throwIfAborted()

      if (ownerId !== account.ownerId || !account.current())
        throw new Error('账号已切换，请回到原账号核对历史版本')
    }

    return requestConfirm(
      {
        id: crypto.randomUUID(),
        toolName: 'save_current_resume_version',
        preview: {
          kind: 'version-save',
          title: '保存历史版本',
          summary: args.versionName
            ? `保存为版本「${String(args.versionName)}」`
            : '保存当前简历为一个新的历史版本',
        },
        apply: async () => {
          assertCurrent()

          const record = await getResumeHistoryResume(resumeId)

          assertCurrent()

          const snapshot = buildResumeSnapshot(record)

          const created = await createResumeHistoryVersion(
            {
              resume_id: resumeId,
              version_name: args.versionName ? String(args.versionName) : null,
              description: args.description ? String(args.description) : null,
              source_type: 'ai_optimize',
              snapshot,
              content_hash: await createResumeSnapshotHash(snapshot),
              base_updated_at: record.updated_at,
            },
            assertCurrent,
          )

          return { ok: true, resumeId, versionNo: created.version_no }
        },
      },
      context?.signal,
    )
  },
})

registerTool({
  name: 'restore_current_resume_version',
  description:
    '把「本对话正在操作」的简历恢复到某个历史版本（默认会先备份当前内容）。versionId 从 list_resume_versions 获得（即版本记录的 id）。仅当本对话已绑定该简历时可用。此操作需用户确认。',
  parameters: {
    type: 'object',
    properties: {
      versionId: { type: 'number', description: '要恢复到的版本记录 id' },
      backup: {
        type: 'boolean',
        description: '恢复前是否备份当前内容（默认 true）',
      },
    },
    required: ['versionId'],
    additionalProperties: false,
  },
  mode: 'write',
  policy: { scope: 'target-resume', confirmation: 'required' },
  execute: async (args, context) => {
    const resumeId = context?.target
      ? context.target.resumeId
      : resolveActiveResumeId()

    if (!resumeId)
      return {
        error:
          '当前对话还没有绑定简历。请先在本对话里用 open_resume 打开要恢复的简历。',
      }
    if (isOfflineResumeId(resumeId))
      return { error: '本地简历暂不支持历史版本，请先同步到云端。' }

    const versionId = Number(args.versionId)

    if (!Number.isFinite(versionId)) return { error: 'versionId 必须是数字' }

    const account = captureResumeAccount()
    const ownerId = account.ownerId

    if (!ownerId || (context?.target && context.target.ownerId !== ownerId))
      return { error: '账号已切换，请重新选择简历。' }

    const assertCurrent = () => {
      context?.signal?.throwIfAborted()

      if (!account.current())
        throw new Error('账号已切换，请回到原账号核对恢复结果')
    }

    const strategy = args.backup === false ? 'without_backup' : 'with_backup'

    const [target, baseline] = await Promise.all([
      getFrozenVersionForRestore(resumeId, versionId),
      readRestoreBaseline(resumeId, strategy),
    ])

    assertCurrent()

    if (!target) return { error: '未在当前简历下找到该版本' }

    const operationId = crypto.randomUUID()

    return requestConfirm(
      {
        id: operationId,
        toolName: 'restore_current_resume_version',
        preview: {
          kind: 'version-restore',
          title: '恢复历史版本',
          summary: `恢复到 V${target.version_no}${strategy === 'with_backup' ? '（恢复前自动备份当前内容）' : '（不备份，直接覆盖）'}`,
        },
        apply: async () => {
          assertCurrent()

          const receipt = await restoreResumeHistoryVersion(
            {
              ownerId,
              operationId,
              resumeId,
              targetVersion: target,
              ...baseline,
            },
            assertCurrent,
          )

          if (receipt.status === 'rejected') throw new Error(receipt.message)
          if (receipt.status === 'unconfirmed') throw receipt.error

          acknowledgeResumeRestores(ownerId, resumeId, [operationId]).catch(
            () => undefined,
          )

          // 历史版本全量恢复已清空远端 Yjs 持久化态；若该简历当前开着协作会话，同步停用避免旧内存态覆盖。
          import('@/modules/collaboration/flows/session')
            .then(({ useCollaborationStore }) => {
              const collab = useCollaborationStore.getState()

              if (collab.resumeId === resumeId && collab.phase !== 'idle') {
                return collab.stopSharing({ silent: true, bestEffort: true })
              }
            })
            .catch(() => undefined)

          return { ok: true, resumeId, restoredFrom: target.version_no }
        },
      },
      context?.signal,
    )
  },
})

registerTool({
  name: 'delete_resume_version',
  description:
    '删除某个历史版本。versionId 从 list_resume_versions 获得（版本记录的 id）。不可恢复，此操作需用户确认。',
  parameters: {
    type: 'object',
    properties: { versionId: { type: 'number', description: '版本记录 id' } },
    required: ['versionId'],
    additionalProperties: false,
  },
  mode: 'write',
  policy: { scope: 'account', confirmation: 'required' },
  execute: async (args, context) => {
    const versionId = Number(args.versionId)

    if (!Number.isFinite(versionId)) return { error: 'versionId 必须是数字' }

    const account = captureResumeAccount()

    if (
      !account.ownerId ||
      (context?.target && context.target.ownerId !== account.ownerId)
    )
      return { error: '账号已切换，请重新选择简历。' }

    const target = await prepareHistoryVersionDeletion(versionId)

    if (!account.current() || account.ownerId !== target.ownerId)
      return { error: '账号已切换，请重新选择简历。' }

    const label = target.name?.trim() ? `「${target.name.trim()}」` : ''

    return requestConfirm(
      {
        id: crypto.randomUUID(),
        toolName: 'delete_resume_version',
        preview: {
          kind: 'version-delete',
          title: '删除历史版本',
          summary: `将永久删除「${target.resumeName || '未命名简历'}」的 V${target.versionNo}${label}及内部评论，无法恢复。`,
        },
        apply: async () => {
          context?.signal?.throwIfAborted()

          if (!account.current()) return { error: '账号已切换，请重新确认。' }

          await deleteResumeHistoryVersion(target)

          return { ok: true, resumeId: target.resumeId, versionId }
        },
      },
      context?.signal,
    )
  },
})

async function readRestoreBaseline(
  resumeId: string,
  strategy: 'with_backup' | 'without_backup',
) {
  if (strategy === 'without_backup') {
    const current = await readCloudResumeRevision(resumeId)

    return { strategy, currentUpdatedAt: current.updated_at }
  }

  const current = await getResumeHistoryResume(resumeId)

  return {
    strategy,
    currentUpdatedAt: current.updated_at,
    currentSnapshot: buildResumeSnapshot(current),
  }
}
