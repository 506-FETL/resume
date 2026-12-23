import { versionEdits } from '../../domain/metadata'
import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import { resumeChanges } from '@/modules/resume/application/changes'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import type {
  CreateResumeHistoryVersionInput,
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

export async function deleteResumeHistoryVersion(id: number) {
  const user = await readSessionOwner()

  if (!user) {
    throw new Error('用户未登陆')
  }

  const { error } = await supabase.rpc(
    'delete_resume_history_version_with_comments',
    {
      p_history_version_id: id,
    },
  )

  if (error) {
    throw error
  }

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
