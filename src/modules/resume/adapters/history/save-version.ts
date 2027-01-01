import { accountIdentity } from '@/modules/identity/store/account'
import supabase from '@/lib/transport/supabase/client'
import { resumeChanges } from '../../application/changes'
import { resumeReferenceDate } from '../../contracts/history'
import type { ResumeHistoryVersionMeta } from '../../contracts/history'

type Kind = 'manual' | 'ai_optimize' | 'quick'

export async function saveHistoryVersion(
  resumeId: string,
  kind: Kind,
  command: Record<string, unknown>,
  operation: string,
  assertCurrent?: (id: string) => void,
) {
  const owner = accountIdentity.getState().userId

  if (!owner) throw new Error('用户未登录')

  assertCurrent?.(owner)

  const { data, error } = await supabase.rpc('save_resume_version_once', {
    p_owner: owner,
    p_operation: operation,
    p_resume_id: resumeId,
    p_kind: kind,
    p_command:
      kind === 'quick'
        ? command
        : {
            ...command,
            projection_reference_date: resumeReferenceDate(new Date()),
          },
  })

  if (accountIdentity.getState().userId !== owner)
    throw new Error('账号已切换，请回到原账号核对历史版本')

  assertCurrent?.(owner)

  if (['PS409', 'PS410', '23505', '42501'].includes(error?.code ?? '')) {
    if (error?.code === '42501')
      throw new Error('当前账号无法保存这份简历或关联岗位')

    throw new Error('简历或保存请求已变化，请刷新后重新确认')
  }

  if (
    error ||
    data?.operation_id !== operation ||
    data.resume_id !== resumeId ||
    !data.version?.id ||
    data.version.user_id !== owner ||
    typeof data.replayed !== 'boolean' ||
    (kind === 'quick' && !data.active_id)
  )
    throw new Error('未能确认版本已保存，请按原内容重试', { cause: error })

  resumeChanges.publish(owner, 'version')

  return {
    version: data.version as ResumeHistoryVersionMeta,
    activeId: data.active_id as number | null,
    replayed: data.replayed as boolean,
  }
}
