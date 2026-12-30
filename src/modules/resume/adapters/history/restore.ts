import { currentRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import { z } from 'zod'
import { backgroundFailure } from '@/lib/diagnostics'
import supabase from '@/lib/transport/supabase/client'
import { resumeChanges } from '../../application/changes'
import { notifyResumeReadChanged } from '../../application/read-events'
import { confirmResumeSave } from '../../application/save-receipt'
import type { ResumeSnapshot } from '../../contracts/history'
import type {
  RestoreCommit,
  RestoreReceipt,
} from '../../application/restore-version'
import { frozenVersion } from './frozen-version'

export async function readFrozenVersion(
  ownerId: string,
  resumeId: string,
  versionId: number,
) {
  const { data, error } = await supabase
    .from('resume_config_versions')
    .select('id,version_no,updated_at,snapshot')
    .eq('user_id', ownerId)
    .eq('resume_id', resumeId)
    .eq('id', versionId)
    .eq('status', 'frozen')
    .maybeSingle()

  if (error) throw error

  if (!data) return null

  return z
    .object({
      id: z.number().int().positive(),
      version_no: z.number().int().positive(),
      updated_at: z.iso.datetime({ offset: true }),
      snapshot: z.unknown(),
    })
    .parse(data)
}

// 产生候选文档和提交它是同一次恢复。绑定账号、简历和协作基线，调用方只能提交这份候选。
export async function prepareRestore(
  resumeId: string,
  ownerId: string,
  snapshot: ResumeSnapshot,
) {
  const { prepareRestoreDocument } = await import('../automerge/document/sync')
  const prepared = await prepareRestoreDocument(resumeId, ownerId, snapshot)

  return {
    snapshot: prepared.snapshot,
    commit(command: RestoreCommit) {
      return commitRestore(ownerId, resumeId, prepared, command)
    },
  }
}

type PreparedDocument = Awaited<
  ReturnType<typeof import('../automerge/document/sync').prepareRestoreDocument>
>

async function commitRestore(
  ownerId: string,
  resumeId: string,
  prepared: PreparedDocument,
  command: RestoreCommit,
): Promise<RestoreReceipt> {
  const { operationId, target } = command

  // 协作文档已包含照片。恢复投影直接复用锁定版本的照片，避免重复上传。
  const { photo: _photo, ...basics } = prepared.snapshot.basics

  const { data, error } = await supabase.rpc('restore_resume_version', {
    p_owner: ownerId,
    p_resume_id: resumeId,
    p_operation: operationId,
    p_target_id: target.id,
    p_target_revision: target.updated_at,
    p_target_no: target.version_no,
    p_expected_revision: command.currentUpdatedAt,
    p_with_backup: command.backupHash !== null,
    p_document: prepared.document,
    p_expected_heads: prepared.expectedHeads,
    p_snapshot: { ...prepared.snapshot, basics },
    p_content_hash: command.contentHash,
    p_backup_hash: command.backupHash,
  })

  if (error?.code === 'PS409' || error?.code === '40001')
    return {
      status: 'rejected',
      reason: 'conflict',
      message: '当前简历或目标版本已变化，请刷新后重新确认',
    }
  if (error?.code === '42501')
    return {
      status: 'rejected',
      reason: 'denied',
      message: '当前账号无法恢复这份简历',
    }
  if (error?.code === '22023')
    return {
      status: 'rejected',
      reason: 'invalid',
      message: '版本数据格式异常，未恢复简历，请刷新后重新核对',
    }

  const unknown = '未能确认恢复结果，请刷新版本记录核对'

  if (
    error ||
    data?.operation_id !== operationId ||
    data?.resume_id !== resumeId ||
    data?.target_id !== target.id ||
    data?.target_no !== target.version_no
  )
    return {
      status: 'unconfirmed',
      error: new Error(unknown, { cause: error }),
    }

  notifyResumeReadChanged(resumeId)
  resumeChanges.publish(ownerId, 'version')

  if (data.replayed === true) return { status: 'replayed' }

  const receipt = z
    .object({
      replayed: z.literal(false),
      restored: frozenVersion,
      backup: command.backupHash ? frozenVersion : z.null(),
    })
    .safeParse(data)

  if (
    !receipt.success ||
    receipt.data.restored.user_id !== ownerId ||
    receipt.data.restored.resume_id !== resumeId ||
    receipt.data.restored.content_hash !== command.contentHash ||
    (receipt.data.backup?.content_hash ?? null) !== command.backupHash
  )
    return { status: 'unconfirmed', error: new Error(unknown) }

  try {
    const current = confirmResumeSave(data.current, resumeId, true)

    await currentRichTextSession(resumeId)
      ?.end(true)
      .catch(backgroundFailure.request)

    return {
      status: 'committed',
      current,
      restored: receipt.data.restored,
      backup: receipt.data.backup,
    }
  } catch (cause) {
    return {
      status: 'unconfirmed',
      error: cause instanceof Error ? cause : new Error(unknown, { cause }),
    }
  }
}
