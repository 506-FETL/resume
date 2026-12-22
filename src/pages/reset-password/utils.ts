import type { RecoveryIdentity } from '@/modules/identity/adapters/recovery'

export function validateRecoveryPassword(
  password: string,
  confirmation: string,
) {
  if (!password) return '请输入新密码'
  if (password.length < 6) return '新密码至少需要 6 个字符'
  if (password !== confirmation) return '两次输入的新密码不一致'

  return null
}

export function isSameRecovery(
  left: RecoveryIdentity,
  right: RecoveryIdentity,
) {
  return left.userId === right.userId && left.sessionId === right.sessionId
}
