import { toast } from 'sonner'
import { toggleError } from '../contracts/publication'
import type { ResumeShareRecord } from '../contracts/share.types'
import { hasShareExpired } from '../domain/status'
import useShareStore from '../store'

export async function toggleShareLink(share: ResumeShareRecord) {
  const active = !share.is_active

  if (active && hasShareExpired(share.expires_at, Date.now())) {
    toast.error('链接已过期，请先修改到期日期')

    return
  }

  try {
    await useShareStore.getState().setActive(share, active)
    toast.success(active ? '链接已启用' : '链接已关闭')
  } catch (error) {
    toast.error(toggleError(error))
  }
}
