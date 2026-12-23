// 只读取旧客户端留下的待设密标记。新链接由数据库保护，移除密码后其他设备不应继续拦截。
const key = (id: string) => 'resume-share:password-required:' + id

export function hasLegacyPasswordIntent(id: string) {
  try {
    return globalThis.localStorage?.getItem(key(id)) === '1'
  } catch {
    return false
  }
}

export function clearLegacyPasswordIntent(id: string) {
  try {
    globalThis.localStorage?.removeItem(key(id))
  } catch {
    // 旧标记只会令下一次启用再次核实密码。
  }
}
