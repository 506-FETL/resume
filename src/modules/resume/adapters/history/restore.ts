import { z } from 'zod'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { resumeChanges } from '../../application/changes'
import { notifyResumeReadChanged } from '../../application/read-events'
import { confirmResumeSave } from '../../application/save-receipt'
import type {
  RestoreCommand,
  RestoreReceipt,
} from '../../application/restore-version'

const version = z.object({
  id: z.number().int().positive(),
  user_id: z.uuid(),
  resume_id: z.uuid(),
  version_no: z.number().int().positive(),
  version_name: z.string().nullable(),
  milestone_name: z.string().nullable(),
  description: z.string().nullable(),
  source_type: z.enum(['restore', 'autosave']),
  status: z.literal('frozen'),
  tags: z.array(z.string()).nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  content_hash: z.string(),
  base_updated_at: z.string().nullable(),
  company_id: z.string().nullable(),
  submitted_at: z.string().nullable(),
  document_revision: z.number().int(),
  projection_reference_date: z.string(),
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

  if (!data) throw new Error('未找到该历史版本，请刷新后重新确认')

  return z
    .object({
      id: z.number().int().positive(),
      version_no: z.number().int().positive(),
      updated_at: z.iso.datetime({ offset: true }),
      snapshot: z.unknown(),
    })
    .parse(data)
}

export async function commitRestore(
  command: RestoreCommand,
): Promise<RestoreReceipt> {
  const { ownerId, operationId, resumeId, targetId } = command

  await assertOwner(ownerId)

  // 协作文档已包含照片。恢复投影直接复用锁定版本的照片，避免重复上传。
  const { photo: _photo, ...basics } = command.snapshot.basics

  const { data, error } = await supabase.rpc('restore_resume_version', {
    p_owner: ownerId,
    p_resume_id: resumeId,
    p_operation: operationId,
    p_target_id: targetId,
    p_target_revision: command.targetRevision,
    p_target_no: command.targetNo,
    p_expected_revision: command.revision,
    p_with_backup: command.backupHash !== null,
    p_document: command.document,
    p_expected_heads: command.expectedHeads,
    p_snapshot: { ...command.snapshot, basics },
    p_content_hash: command.contentHash,
    p_backup_hash: command.backupHash,
  })

  if (error?.code === 'PS409' || error?.code === '40001')
    throw new Error('当前简历或目标版本已变化，请刷新后重新确认')
  if (error?.code === '42501') throw new Error('当前账号无法恢复这份简历')
  if (error?.code === '22023')
    throw new Error('版本数据格式异常，未恢复简历，请刷新后重新核对')

  const unknown = '未能确认恢复结果，请刷新版本记录核对'

  if (
    error ||
    data?.operation_id !== operationId ||
    data?.resume_id !== resumeId ||
    data?.target_id !== targetId ||
    data?.target_no !== command.targetNo
  )
    throw new Error(unknown, { cause: error })

  await assertOwner(ownerId)
  notifyResumeReadChanged(resumeId)
  resumeChanges.publish(ownerId, 'version')

  if (data.replayed === true) return { replayed: true }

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
    throw new Error(unknown)

  return {
    replayed: false,
    current: confirmResumeSave(data.current, resumeId, true),
    restored: restored.data,
    backup: backup.data,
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
