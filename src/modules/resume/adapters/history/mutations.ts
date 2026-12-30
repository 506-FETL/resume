import { historyDigest } from './snapshot-hash'
import { saveHistoryVersion } from './save-version'
import { resumeChanges } from '@/modules/resume/application/changes'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import type {
  CreateResumeHistoryVersionInput,
  ResumeHistoryVersionListItem,
  ResumeHistoryVersionListRow,
  UpdateResumeHistoryVersionInput,
} from '@/modules/resume/contracts/history'
import { VERSION_LIST_SELECTOR } from './queries/selectors'

export async function createNextResumeVersion(
  resumeId: string,
  versionName: string | null,
  operation: string,
) {
  const result = await saveHistoryVersion(
    resumeId,
    'quick',
    {
      version_name: versionName?.trim() || null,
    },
    operation,
  )

  return { versionId: result.activeId, replayed: result.replayed }
}

export async function createResumeHistoryVersion(
  input: CreateResumeHistoryVersionInput,
  assertCurrent?: (ownerId: string) => void,
) {
  const { resume_id, source_type = 'manual' } = input

  const { version, replayed } = await saveHistoryVersion(
    resume_id,
    source_type,
    {
      version_name: input.version_name ?? null,
      description: input.description ?? null,
      milestone_name: input.milestone_name ?? null,
      tags: input.tags ?? [],
      snapshot: input.snapshot,
      content_hash: input.content_hash ?? (await historyDigest(input.snapshot)),
      base_updated_at: input.base_updated_at ?? null,
      company_id: input.company_id ?? null,
      submitted_at: input.submitted_at ?? null,
    },
    null,
    assertCurrent,
  )

  return { ...version, snapshot: input.snapshot, replayed }
}

export async function updateResumeHistoryVersion(
  resumeId: string,
  original: ResumeHistoryVersionListItem,
  input: UpdateResumeHistoryVersionInput,
) {
  const user = await readSessionOwner()

  if (!user) throw new Error('用户未登陆')

  const changes = Object.fromEntries(
    Object.entries(input).filter(([key, value]) => {
      const previous = original[key as keyof UpdateResumeHistoryVersionInput]

      return (
        value !== undefined &&
        (key === 'tags'
          ? JSON.stringify(previous) !== JSON.stringify(value)
          : (typeof previous === 'string'
              ? previous.trim() || null
              : previous) !== value)
      )
    }),
  )

  if (!Object.keys(changes).length) return original

  const { data, error } = await supabase
    .from('resume_config_versions')
    .update(changes)
    .eq('id', original.id)
    .eq('resume_id', resumeId)
    .eq('user_id', user.id)
    .eq('status', 'frozen')
    .eq('updated_at', original.updated_at)
    .select(VERSION_LIST_SELECTOR)
    .maybeSingle()

  if (error) throw error
  if (!data) throw new Error('版本信息已变化，请保留输入，刷新后重新核对。')
  if (data.id !== original.id)
    throw new Error('未能确认版本信息已保存，请刷新核对。')

  return data as ResumeHistoryVersionListRow
}

function deletionFailure(code: string, message: string) {
  if (code === 'PS412' || code === '23503')
    return new Error(
      '此版本仍被分享引用。请先在分享管理中更换版本或删除相关链接，包括已归档的链接。',
    )
  if (code === 'P0002' || code === '42501')
    return new Error('版本已删除或当前账号不可访问')

  return new Error(message)
}

// 助手只拿到版本 ID，确认卡需要展示所属简历与版本名称。
export async function readHistoryDeletionSummary(versionId: number) {
  const { data, error } = await supabase
    .from('resume_config_versions')
    .select(
      'user_id,resume_id,version_no,version_name,resume:resume_config!resume_config_versions_resume_id_fkey(display_name)',
    )
    .eq('id', versionId)
    .eq('status', 'frozen')
    .single()
    .overrideTypes<
      {
        user_id: string
        resume_id: string
        version_no: number
        version_name: string | null
        resume: { display_name: string | null }
      },
      { merge: false }
    >()

  if (error || !data) throw deletionFailure(error?.code, '未找到该历史版本')

  return {
    ownerId: data.user_id,
    resumeId: data.resume_id,
    versionId,
    versionNo: data.version_no,
    name: data.version_name,
    resumeName: data.resume?.display_name,
  }
}

export async function deleteResumeHistoryVersion({
  ownerId,
  versionId: id,
}: {
  ownerId: string
  versionId: number
}) {
  const user = await readSessionOwner()

  if (user?.id !== ownerId)
    throw new Error('账号已切换，请重新核对待删除的版本')

  const { data, error } = await supabase.rpc('delete_history_version', {
    p_version_id: id,
  })

  if (error)
    throw deletionFailure(error.code, '未能确认版本已删除，请刷新后核对')
  if (data !== id) throw new Error('未能确认版本已删除，请回到原账号核对')

  resumeChanges.publish(user.id, 'version')

  if (
    typeof BroadcastChannel === 'undefined' &&
    typeof window !== 'undefined'
  ) {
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
