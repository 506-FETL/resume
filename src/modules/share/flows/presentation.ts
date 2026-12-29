import { deriveShareStatus } from '@/modules/share/domain/status'
import type { LinkCheckpoint } from '@/modules/share/contracts/publication'
import { formatDateTime } from '@/utils/date'
import type { VersionDialogSelection } from '@/modules/share/flows/types'
import type {
  ResumeShareRecord,
  ShareVersionSelection,
  ShareVersionSource,
} from '@/modules/share/contracts/share.types'

export function describeRecoveredLink(
  link: LinkCheckpoint & { phase: 'published' },
  now: number,
) {
  const status = deriveShareStatus(
    {
      archivedAt: link.archivedAt,
      expires_at: link.expiresAt,
      is_active: link.active,
    },
    now,
  )

  const label = {
    active: '已启用',
    inactive: link.passwordPending ? '待设密码' : '已关闭',
    expired: '已过期',
    archived: '已归档',
  }[status]

  return [
    link.label || '未命名链接',
    formatDateTime(Date.parse(link.createdAt)),
    label,
  ].join(' · ')
}

export function formatSharedContacts({
  showPhone,
  showEmail,
}: Pick<ResumeShareRecord, 'showPhone' | 'showEmail'>) {
  if (showPhone) return showEmail ? '显示手机号和邮箱' : '仅显示手机号'

  return showEmail ? '仅显示邮箱' : '隐藏手机号和邮箱'
}

export function formatShareVersionSource(source: ShareVersionSource) {
  return source.kind === 'current'
    ? '随编辑更新'
    : `固定版本 · V${source.versionNo} · ${source.versionLabel}`
}

export function toVersionDialogSelection(
  source: ShareVersionSource,
): VersionDialogSelection {
  if (source.kind === 'current') return source

  if (source.versionId != null) {
    return {
      kind: 'history',
      versionId: source.versionId,
    }
  }

  return {
    kind: 'deleted-history',
    versionNo: source.versionNo,
    versionLabel: source.versionLabel,
    versionCreatedAt: source.versionCreatedAt,
  }
}

export function isPublishableVersionSelection(
  value: VersionDialogSelection,
): value is ShareVersionSelection {
  return value.kind === 'current' || value.kind === 'history'
}

export function buildShareUrl(token: string) {
  return `${window.location.origin}/share/view/${token}`
}

export function formatShareUrlForDisplay(url: string) {
  try {
    const parsed = new URL(url)
    const token = parsed.pathname.split('/').at(-1) ?? ''

    const shortToken =
      token.length > 18 ? `${token.slice(0, 8)}…${token.slice(-7)}` : token

    return `${parsed.host}/share/view/${shortToken}`
  } catch {
    return url
  }
}

export function dateToExpiryIso(date: Date | undefined) {
  if (!date) return null

  const next = new Date(date)

  next.setHours(23, 59, 59, 999)

  return next.toISOString()
}

export function expiryIsoToDate(value: string | null) {
  return value ? new Date(value) : undefined
}
