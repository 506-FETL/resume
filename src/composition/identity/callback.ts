import { readCallback } from '@/modules/identity/application/auth/recovery-callback'

// 认证 SDK 消费回调参数前保存入口意图，权限仍由会话决定。
export const { recoveryCallback, hasAuthCallback } = readCallback(
  new URL(window.location.href),
)
