import { expect, it, vi } from 'vitest'
import { stopSession, type SessionExit } from '../stop-session'

const invitation: SessionExit = {
  sessionId: 'invite',
  resumeId: 'r',
  mode: 'confirmed',
  role: 'guest',
  leaseId: 'member',
  connected: false,
}

function setup() {
  return {
    revoke: vi
      .fn<Parameters<typeof stopSession>[1]['revoke']>()
      .mockResolvedValue({ revoked: true }),
    current: vi.fn(() => true),
    finish: vi.fn(),
    warn: vi.fn(),
  }
}

it('尚未收到鉴权结果时只清理本地状态', async () => {
  const ports = setup()

  await stopSession({ ...invitation, leaseId: null }, ports)
  expect(ports.revoke).not.toHaveBeenCalled()
  expect(ports.finish).toHaveBeenCalledWith({ status: 'detached' })
})

it('鉴权完成后撤销未获确认，保留同一租约直到重试成功', async () => {
  const ports = setup()

  ports.revoke.mockResolvedValueOnce({ revoked: false })
  await expect(stopSession(invitation, ports)).rejects.toThrow('未确认')

  expect(ports.finish).toHaveBeenCalledWith(
    expect.objectContaining({ status: 'unconfirmed', phase: 'error' }),
  )

  await stopSession(invitation, ports)
  expect(ports.revoke.mock.calls[0]).toEqual(ports.revoke.mock.calls[1])

  expect(ports.revoke).toHaveBeenLastCalledWith(
    expect.objectContaining({ memberLeaseId: 'member' }),
  )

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
})
