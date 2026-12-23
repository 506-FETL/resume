import { expect, it, vi } from 'vitest'
import { stopSession } from '../stop-session'
import type { SessionExit } from '../../domain/session-exit'

const invitation: SessionExit = {
  sessionId: 'invite',
  resumeId: 'r',
  mode: 'confirmed',
  role: 'guest',
  hostLeaseId: null,
  hostProtocol: null,
  guestAccess: null,
  pendingGuest: { memberLeaseId: 'member', protocolVersion: 2 },
}

function setup() {
  return {
    revoke: vi
      .fn<Parameters<typeof stopSession>[1]['revoke']>()
      .mockResolvedValue({ revoked: true }),
    current: vi.fn(() => true),
    finish: vi.fn(),
    warn: vi.fn(),
    clearPending: vi.fn(),
  }
}

it('尚在鉴权时撤销未获确认，保留同一租约直到重试成功', async () => {
  const ports = setup()

  ports.revoke.mockResolvedValueOnce({ revoked: false })
  await expect(stopSession(invitation, ports)).rejects.toThrow('未确认')
  expect(ports.clearPending).not.toHaveBeenCalled()

  expect(ports.finish).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'unconfirmed', phase: 'error' }),
  )

  await stopSession(invitation, ports)
  expect(ports.revoke.mock.calls[0]).toEqual(ports.revoke.mock.calls[1])

  expect(ports.revoke).toHaveBeenLastCalledWith(
    expect.objectContaining({ memberLeaseId: 'member' }),
  )

  expect(ports.clearPending).toHaveBeenCalledOnce()
  expect(ports.finish).toHaveBeenLastCalledWith({ status: 'revoked' })
})

it('切到新会话后不消费旧会话的撤销回执', async () => {
  const ports = setup()

  ports.revoke.mockImplementationOnce(async () => {
    ports.current.mockReturnValue(false)

    return { revoked: true }
  })

  await stopSession(invitation, ports)
  expect(ports.finish).not.toHaveBeenCalled()
  expect(ports.clearPending).not.toHaveBeenCalled()
})
