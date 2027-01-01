import { vi } from 'vitest'

export function createChannel() {
  const listeners = new Map<string, (data: unknown) => void>()

  const channel = {
    on: (
      _type: string,
      { event }: { event: string },
      receive: (data: unknown) => void,
    ) => {
      listeners.set(event, receive)

      return channel
    },
    subscribe: vi.fn<(status: (status: string) => void) => void>(),
    unsubscribe: vi.fn(),
    send: vi.fn(),
    track: vi.fn(async (_presence: { userId: number }) => undefined),
    presenceState: vi.fn<() => Record<string, unknown[]>>(() => ({
      self: [],
      peer: [],
    })),
    emit: (event: string, data: unknown = {}) => listeners.get(event)?.(data),
    status: (status = 'SUBSCRIBED') =>
      channel.subscribe.mock.calls[0][0](status),
  }

  return channel
}
