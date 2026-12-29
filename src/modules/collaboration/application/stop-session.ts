import type { CollaborationRole } from '../contracts/session'

export interface SessionExit {
  sessionId: string
  resumeId: string
  mode: 'best-effort' | 'confirmed'
  role: CollaborationRole
  connected: boolean
  leaseId?: string | null
}

interface Lease {
  sessionId: string
  resumeId: string
  hostLeaseId?: string
  memberLeaseId?: string
}

type StopOutcome =
  | { status: 'detached' }
  | { status: 'revoked' }
  | { status: 'unconfirmed'; phase: 'connected' | 'error'; error: unknown }

interface StopPorts {
  current(): boolean
  revoke(lease: Lease): Promise<{ revoked: boolean }>
  warn(step: CollaborationRole, error: unknown): void
  finish(result: StopOutcome): void
}

export async function stopSession(input: SessionExit, ports: StopPorts) {
  const { sessionId, resumeId, role, leaseId } = input

  if (!leaseId) {
    ports.finish({ status: 'detached' })

    return
  }

  const lease =
    role === 'host'
      ? { sessionId, resumeId, hostLeaseId: leaseId }
      : { sessionId, resumeId, memberLeaseId: leaseId }

  if (input.mode === 'best-effort') {
    ports.revoke(lease).catch((error) => ports.warn(role, error))
    ports.finish({ status: 'detached' })

    return
  }

  try {
    const result = await ports.revoke(lease)

    if (!ports.current()) return
    if (!result.revoked) throw new Error('服务端未确认关闭协作，请重试')
  } catch (error) {
    if (!ports.current()) return

    ports.finish({
      status: 'unconfirmed',
      phase: input.connected ? 'connected' : 'error',
      error,
    })

    throw error
  }

  ports.finish({ status: 'revoked' })
}
