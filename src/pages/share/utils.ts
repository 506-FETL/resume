import { SHARE_PURPOSE_LABELS } from '@/modules/share/domain/purpose'
import type { Share } from './types'

export function linkName(share: Share) {
  return (
    share.label?.trim() ||
    (share.purpose ? SHARE_PURPOSE_LABELS[share.purpose] : '未设置用途')
  )
}
