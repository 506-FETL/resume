import { hashPassword } from '../reader/password.ts'

// 未提交不修改，显式 null 才清除。解析失败不能意外解除链接保护。
export function passwordError(raw: unknown, required: boolean) {
  if (raw === undefined) return required ? 'password_required' : null
  if (raw === null) return null
  if (typeof raw !== 'string' || !raw.trim()) return 'invalid_password'

  return raw.length > 128 ? 'password_too_long' : null
}

export async function passwordPatch(password: string | null) {
  return {
    password_hash: password === null ? null : await hashPassword(password),
  }
}
