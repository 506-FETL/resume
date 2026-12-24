import { resumeChanges } from '@/modules/resume/application/changes'
import {
  VersionFreezeRejected,
  type FreezeShareVersionCommand,
  type ResumeHistoryShareReleaseRow,
} from '../../contracts/history'
import supabase from '@/lib/transport/supabase/client'
import { readSessionOwner } from '@/lib/transport/supabase/session'
import { VERSION_SHARE_RELEASE_SELECTOR } from './queries/selectors'

type FrozenRow = ResumeHistoryShareReleaseRow & {
  id: number
  user_id: string
  company_id: string | null
}

function freezeFailure(code: string) {
  switch (code) {
    case 'PS409':
      return new VersionFreezeRejected('conflict', '原投递版本已变更')
    case 'PS410':
      return new VersionFreezeRejected('removed', '原投递版本已不可用')
    case '42501':
    case 'P0002':
      return new VersionFreezeRejected('denied', '无法访问这份简历或岗位')
    case '23505':
    case '55P03':
    case '40P01':
    case '40001':
    case '57014':
      return new VersionFreezeRejected(
        'rolled-back',
        '本次未保存投递版本，请重试',
      )
    case '23502':
    case '23503':
    case '23514':
    case '22023':
      return new VersionFreezeRejected(
        'invalid',
        '无法保存当前投递版本，请检查简历内容',
      )
    default:
      return new Error('尚未确认投递版本是否已保存')
  }
}

export async function freezeShareVersion(
  command: FreezeShareVersionCommand,
  assertCurrent: (ownerId?: string) => void,
  recovery: { replaceOperationId?: string; displayName: string | null },
) {
  const user = await readSessionOwner()

  if (!user) throw new VersionFreezeRejected('denied', '请先登录')

  assertCurrent(user.id)

  const { data, error, status } = await supabase
    .rpc('freeze_share_version_tracked', {
      p_owner_id: user.id,
      p_replace_operation_id: recovery.replaceOperationId ?? null,
      p_display_name: recovery.displayName,
      p_resume_id: command.resumeId,
      p_operation_id: command.operationId,
      p_company_id: command.companyId,
      p_version_name: command.versionName,
      p_snapshot: command.snapshot,
      p_projection_reference_date: command.projectionReferenceDate,
    })
    .select('id,user_id,company_id,' + VERSION_SHARE_RELEASE_SELECTOR)
    .single<FrozenRow>()

  assertCurrent(user.id)

  if (status === 408 || status === 504)
    throw new Error('尚未确认投递版本是否已保存')
  if (error) throw freezeFailure(error.code)

  // 只使用数据库读回的已冻结正文。回执异常时保留操作号，不能改为普通插入。
  if (
    !data ||
    data.user_id !== user.id ||
    data.resume_id !== command.resumeId ||
    data.company_id !== command.companyId ||
    data.status !== 'frozen' ||
    !Number.isSafeInteger(data.id) ||
    data.id <= 0 ||
    !Number.isSafeInteger(data.version_no) ||
    data.version_no <= 0 ||
    !Number.isSafeInteger(data.document_revision) ||
    data.document_revision <= 0 ||
    data.projection_reference_date !== command.projectionReferenceDate ||
    !data.created_at ||
    !data.snapshot ||
    typeof data.snapshot !== 'object' ||
    Array.isArray(data.snapshot)
  )
    throw new Error('未收到有效的投递版本回执')

  resumeChanges.publish(user.id, 'version')

  return data
}
