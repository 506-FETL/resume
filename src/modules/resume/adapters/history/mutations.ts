import { z } from 'zod'
import { versionEdits } from '../../domain/metadata'
import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import { resumeChanges } from '@/modules/resume/application/changes'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import type {
  CreateResumeHistoryVersionInput,
  HistoryVersionDeletion,
  ResumeHistoryVersionListItem,
  ResumeHistoryVersionListRow,
  ResumeHistoryVersionRow,
  UpdateResumeHistoryVersionInput,
} from '@/modules/resume/contracts/history'
import { VERSION_LIST_SELECTOR, VERSION_SELECTOR } from './queries/selectors'

export async function createNextResumeVersion(
  resumeId: string,
  versionName: string | null,
) {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  const { data, error } = await supabase.rpc('create_next_resume_version', {
    p_resume_id: resumeId,
    p_version_name: versionName?.trim() || null,
  })

  if (error) throw error

  const versionId = Number(data)

  if (!Number.isSafeInteger(versionId) || versionId <= 0)
    throw new Error('新版本创建结果无效')

  resumeChanges.publish(user.id, 'version')

  return versionId
}

export async function createResumeHistoryVersion(
  input: CreateResumeHistoryVersionInput,
  assertCurrent?: (ownerId: string) => void,
) {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登陆')
  }

  assertCurrent?.(user.id)

  const { data, error } = await supabase
    .from('resume_config_versions')
    .insert({
      resume_id: input.resume_id,
      version_name: input.version_name ?? null,
      description: input.description ?? null,
      milestone_name: input.milestone_name ?? null,
      source_type: input.source_type ?? 'manual',
      tags: input.tags ?? [],
      snapshot: input.snapshot,
      content_hash: input.content_hash ?? null,
      base_updated_at: input.base_updated_at ?? null,
      company_id: input.company_id ?? null,
      submitted_at: input.submitted_at ?? null,
      status: 'frozen',
      projection_reference_date: resumeReferenceDate(new Date()),
    })
    .select(VERSION_SELECTOR)
    .single()

  if (error) {
    throw error
  }

  resumeChanges.publish(user.id, 'version')

  return { ...data, snapshot: input.snapshot } as ResumeHistoryVersionRow
}

export async function updateResumeHistoryVersion(
  resumeId: string,
  original: ResumeHistoryVersionListItem,
  input: UpdateResumeHistoryVersionInput,
) {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  const { changes, expected } = versionEdits(original, input)

  if (!Object.keys(changes).length) return original

  const { data, error } = await supabase
    .rpc('edit_resume_version_metadata', {
      p_resume_id: resumeId,
      p_version_id: original.id,
      p_original: expected,
      p_changes: changes,
    })
    .select(VERSION_LIST_SELECTOR)
    .single()

  if (error?.code === 'PS409')
    throw new Error('版本信息已变化，请保留输入，刷新后重新核对。')
  if (error) throw error
  if (data?.id !== original.id)
    throw new Error('未能确认版本信息已保存，请刷新核对。')

  return data as ResumeHistoryVersionListRow
}

const deletionTarget = z.object({
  ownerId: z.uuid(),
  resumeId: z.uuid(),
  resumeName: z.string().nullable(),
  versionId: z.number().int().positive(),
  versionNo: z.number().int().positive(),
  name: z.string().nullable(),
  revision: z.iso.datetime({ offset: true }),
  events: z.array(z.tuple([z.uuid(), z.number().int().nonnegative()])),
})

function deletionFailure(code: string, message: string) {
  if (code === 'PS409')
    return new Error('版本信息或评论已变化，请刷新后重新确认')
  if (code === 'PS412' || code === '23503')
    return new Error(
      '此版本仍被分享引用。请先在分享管理中更换版本或删除相关链接，包括已归档的链接。',
    )
  if (code === 'P0002' || code === '42501')
    return new Error('版本已删除或当前账号不可访问')

  return new Error(message)
}

export async function prepareHistoryVersionDeletion(
  id: number,
  original?: ResumeHistoryVersionListItem,
): Promise<HistoryVersionDeletion> {
  const owner = await readSessionOwner()

  if (!owner) throw new Error('用户未登录')

  const { data, error } = await supabase.rpc(
    'prepare_history_version_deletion',
    {
      p_version_id: id,
      p_seen: original
        ? {
            id: original.id,
            version_no: original.version_no,
            version_name: original.version_name,
            description: original.description,
            milestone_name: original.milestone_name,
            tags:
              original.storedTags === undefined
                ? original.tags
                : original.storedTags,
            company_id: original.company_id,
            submitted_at: original.submitted_at,
          }
        : null,
    },
  )

  if (error) throw deletionFailure(error.code, '暂时无法核对版本，请重试')

  const target = deletionTarget.safeParse(data)

  if (
    !target.success ||
    target.data.versionId !== id ||
    target.data.ownerId !== owner.id
  )
    throw new Error('未能核对待删除的版本，请重新打开')

  return target.data
}

export async function deleteResumeHistoryVersion(
  target: HistoryVersionDeletion,
) {
  const user = await readSessionOwner()
  const id = target.versionId

  if (!user || user.id !== target.ownerId)
    throw new Error('账号已切换，请重新核对待删除的版本')

  const { data, error } = await supabase.rpc(
    'delete_confirmed_history_version',
    {
      p_owner: user.id,
      p_resume_id: target.resumeId,
      p_version_id: id,
      p_revision: target.revision,
      p_events: target.events,
    },
  )

  if (error)
    throw deletionFailure(error.code, '未能确认版本已删除，请刷新后核对')
  if (data !== id || (await readSessionOwner())?.id !== user.id)
    throw new Error('未能确认版本已删除，请回到原账号核对')

  resumeChanges.publish(user.id, 'version')

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('resume-history-version-deleted', {
        detail: { historyVersionId: id },
      }),
    )
  }
  if (typeof BroadcastChannel !== 'undefined') {
    const channel = new BroadcastChannel('resume-history-events')

    channel.postMessage({
      type: 'history-version-deleted',
      historyVersionId: id,
    })

    channel.close()
  }
}
