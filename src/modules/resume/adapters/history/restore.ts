import { z } from 'zod'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { resumeChanges } from '../../application/changes'
import { notifyResumeReadChanged } from '../../application/read-events'
import { confirmResumeSave } from '../../application/save-receipt'
import type { ResumeSnapshot } from '../../contracts/history'
import type {
  RestoreIntent,
  RestoreCommit,
  RestoreReceipt,
} from '../../application/restore-version'
import { frozenVersion } from './frozen-version'

const version = frozenVersion.extend({
  user_id: z.uuid(),
  resume_id: z.uuid(),
  source_type: z.enum(['restore', 'autosave']),
  content_hash: z.string(),
})

const pending = z.array(
  z.object({
    operation_id: z.uuid(),
    target_no: z.number().int().positive(),
    restored_id: z.number().int().positive(),
    still_current: z.boolean(),
    version_exists: z.boolean(),
  }),
)

async function assertOwner(ownerId: string) {
  if ((await readSessionOwner())?.id !== ownerId)
    throw new Error('账号已切换，请回到原账号核对恢复记录')
}

export async function inspectResumeRestore(input: RestoreIntent) {
  const {
    ownerId,
    operationId,
    resumeId,
    targetVersion,
    currentUpdatedAt,
    strategy,
  } = input

  await assertOwner(ownerId)

  const { data, error } = await supabase.rpc('inspect_resume_restore', {
    p_owner: ownerId,
    p_operation: operationId,
    p_resume_id: resumeId,
    p_target_id: targetVersion.id,
    p_target_no: targetVersion.version_no,
    p_target_revision: targetVersion.updated_at,
    p_expected_revision: currentUpdatedAt,
    p_with_backup: strategy === 'with_backup',
  })

  await assertOwner(ownerId)

  if (error?.code === 'PS409')
    return {
      status: 'rejected',
      reason: 'conflict',
      message: '恢复请求已变化，请重新核对',
    } as const
  if (error?.code === '42501')
    return {
      status: 'rejected',
      reason: 'denied',
      message: '当前账号无法恢复这份简历',
    } as const
  if (error || typeof data !== 'boolean')
    return {
      status: 'unconfirmed',
      error: new Error('未能核实恢复记录，请重试', { cause: error }),
    } as const
  if (!data) return null

  notifyResumeReadChanged(resumeId)
  resumeChanges.publish(ownerId, 'version')

  return { status: 'replayed' } as const
}

export async function readFrozenVersion(
  ownerId: string,
  resumeId: string,
  versionId: number,
) {
  await assertOwner(ownerId)

  const { data, error } = await supabase
    .from('resume_config_versions')
    .select('id,version_no,updated_at,snapshot')
    .eq('user_id', ownerId)
    .eq('resume_id', resumeId)
    .eq('id', versionId)
    .eq('status', 'frozen')
    .maybeSingle()

  if (error) throw error

  await assertOwner(ownerId)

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

  await assertOwner(ownerId)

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

  await assertOwner(ownerId)
  notifyResumeReadChanged(resumeId)
  resumeChanges.publish(ownerId, 'version')

  if (data.replayed === true) return { status: 'replayed' }

  const restored = version.safeParse(data.restored)
  const backup = version.nullable().safeParse(data.backup)

  if (
    data.replayed !== false ||
    !restored.success ||
    !backup.success ||
    restored.data.resume_id !== resumeId ||
    restored.data.user_id !== ownerId ||
    restored.data.source_type !== 'restore' ||
    restored.data.content_hash !== command.contentHash ||
    (backup.data === null) !== (command.backupHash === null) ||
    (backup.data &&
      (backup.data.resume_id !== resumeId ||
        backup.data.user_id !== ownerId ||
        backup.data.source_type !== 'autosave' ||
        backup.data.content_hash !== command.backupHash))
  )
    return { status: 'unconfirmed', error: new Error(unknown) }

  try {
    return {
      status: 'committed',
      current: confirmResumeSave(data.current, resumeId, true),
      restored: restored.data,
      backup: backup.data,
    }
  } catch (cause) {
    return {
      status: 'unconfirmed',
      error: cause instanceof Error ? cause : new Error(unknown, { cause }),
    }
  }
}

export async function pendingResumeRestores(ownerId: string, resumeId: string) {
  await assertOwner(ownerId)

  const { data, error } = await supabase.rpc('pending_resume_restores', {
    p_resume_id: resumeId,
  })

  if (error) throw error

  await assertOwner(ownerId)

  return pending.parse(data)
}

export async function acknowledgeResumeRestores(
  ownerId: string,
  resumeId: string,
  operations: string[],
) {
  if (!operations.length) return

  await assertOwner(ownerId)

  const { error } = await supabase.rpc('acknowledge_resume_restores', {
    p_resume_id: resumeId,
    p_operations: operations,
  })

  if (error) throw error
}
