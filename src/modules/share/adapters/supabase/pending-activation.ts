// 数据库暂未区分普通停用和待设密码。仅保存待核实的记录 ID，
// 不写入令牌、简历内容或密码。私密浏览器禁用存储时仍保留内存保护。
const pending = new Set<string>()

const key = (id: string) => 'resume-share:password-required:' + id

export function markPendingActivation(id: string) {
  pending.add(id)

  try {
    globalThis.localStorage?.setItem(key(id), '1')
  } catch {
    // 当前页面仍受内存保护。
  }
}

export function needsPassword(id: string) {
  if (pending.has(id)) return true

  try {
    return globalThis.localStorage?.getItem(key(id)) === '1'
  } catch {
    return false
  }
}

export function confirmActivation(id: string) {
  pending.delete(id)

  try {
    globalThis.localStorage?.removeItem(key(id))
  } catch {
    // 旧标记只会令下一次启用再次核实密码。
  }
}
