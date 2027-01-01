import {
  SHARE_LABEL_LIMIT,
  SHARE_PASSWORD_LIMIT,
  type SettingsPayload,
} from '../contracts/management'
import { SharePasswordRequired } from '../contracts/publication'
import type { ResumeShareRecord } from '../contracts/share.types'

export type LinkCommand =
  | { kind: 'set-active'; active: boolean }
  | { kind: 'settings'; settings: SettingsPayload }
  | { kind: 'archive' }
  | { kind: 'remove' }

export function passwordEdit(
  hasPassword: boolean,
  enabled: boolean,
  raw: string,
) {
  if (!enabled) return hasPassword ? null : undefined

  const next = raw.trim()

  return next || undefined
}

// 创建时应在冻结版本和生成链接前拒绝无效设置。
export function validateLinkSettings({
  label,
  password,
  expiresAt,
}: Partial<SettingsPayload>) {
  if (label && label.length > SHARE_LABEL_LIMIT)
    throw new Error(`分享名称不能超过${SHARE_LABEL_LIMIT}个字符`)
  if (password != null && !password.trim()) throw new SharePasswordRequired()
  if (password && password.length > SHARE_PASSWORD_LIMIT)
    throw new Error(`访问密码不能超过${SHARE_PASSWORD_LIMIT}个字符`)
  if (expiresAt && Number.isNaN(Date.parse(expiresAt)))
    throw new Error('请重新选择到期日期')
}

// 链接的身份不随发布版本变化。过期由时间决定，归档不可逆，关闭仍可由所有者重新启用。
export function decideLinkChange(
  link: ResumeShareRecord,
  command: LinkCommand,
) {
  if (command.kind === 'remove' || command.kind === 'archive') return command
  if (link.archivedAt) throw new Error('分享已归档，不能修改')

  if (command.kind === 'set-active') return command

  validateLinkSettings(command.settings)

  const { label, expiresAt, allowComments, showPhone, showEmail, password } =
    command.settings

  const changes: Partial<SettingsPayload> = {}

  if (label !== link.label) changes.label = label
  if (expiresAt !== link.expires_at) changes.expiresAt = expiresAt
  if (allowComments !== link.allowComments)
    changes.allowComments = allowComments
  if (showPhone !== undefined && showPhone !== link.showPhone)
    changes.showPhone = showPhone
  if (showEmail !== undefined && showEmail !== link.showEmail)
    changes.showEmail = showEmail
  if (password !== undefined) changes.password = password

  return { ...command, changes }
}
