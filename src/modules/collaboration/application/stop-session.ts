import { planSessionExit, type SessionExit } from '../domain/session-exit'

type ExitPlan = ReturnType<typeof planSessionExit>

type Lease = Extract<ExitPlan, { mode: 'confirmed' }>['target']['lease']

type StopOutcome =
  | { status: 'detached' }
  | { status: 'revoked' }
  | { status: 'unconfirmed'; phase: 'connected' | 'error'; error: unknown }

interface StopPorts {
  current(): boolean
  revoke(lease: Lease): Promise<{ revoked: boolean }>
  clearPending(): void
  broadcast?: () => Promise<void>
  warn(step: 'host' | 'guest' | 'broadcast', error: unknown): void
  finish(result: StopOutcome): void
}

export async function stopSession(input: SessionExit, ports: StopPorts) {
  const plan = planSessionExit(input)

  if (plan.mode === 'best-effort') {
    const { target } = plan

    if (target) {
      ports
        .revoke(target.lease)
        .catch((error) =>
          ports.warn(target.kind === 'host' ? 'host' : 'guest', error),
        )

      if (target.kind === 'pending-guest') ports.clearPending()
    }

    ports.finish({ status: 'detached' })

    return
  }

  try {
    if (plan.mode === 'blocked') throw new Error(plan.reason)

    const result = await ports.revoke(plan.target.lease)

    if (!ports.current()) return
    if (result?.revoked !== true)
      throw new Error('服务端未确认关闭协作，请重试')
    if (plan.target.kind === 'pending-guest') ports.clearPending()
  } catch (error) {
    if (!ports.current()) return

    // 待授权成员尚未接入文档，不能在撤销失败后显示为已连接。
    const pending =
      plan.mode === 'confirmed' && plan.target.kind === 'pending-guest'

    ports.finish({
      status: 'unconfirmed',
      phase: pending ? 'error' : 'connected',
      error,
    })

    throw error
  }

  // 撤销已确认。通知超时不能恢复已经结束的会话。
  if (plan.target.kind === 'host' && ports.broadcast && ports.current()) {
    try {
      await ports.broadcast()
    } catch (error) {
      ports.warn('broadcast', error)
    }
  }

  if (ports.current()) ports.finish({ status: 'revoked' })
}
