export function canReuseConnection(
  active: string | null,
  requested: string,
  ready: boolean,
) {
  return ready && active === requested
}

// 同一房间重连也会换激活编号，上一轮清理不能关闭新的连接。
export function canReleaseConnection(active: number | null, expected?: number) {
  return expected === undefined || expected === active
}
