import type { RichTextInbox } from '../../../contracts/rich-text'
import type { createChannel } from '../../__SPEC__/realtime-channel'

export function wire(room: ReturnType<typeof createChannel>): RichTextInbox {
  return {
    send(packet) {
      room.send({ event: 'yjs-packet', payload: packet })
    },
    topic: () => 'automerge:inbox:box',
    peerCount: () =>
      Object.keys(room.presenceState()).filter((key) => key !== 'self').length,
    listen(handlers) {
      room.on('broadcast', { event: 'yjs-packet' }, (data) =>
        handlers.packet('other', (data as { payload: unknown }).payload),
      )

      room.on('presence', { event: 'leave' }, () => handlers.leave('other'))

      room.subscribe((status) => {
        if (status === 'SUBSCRIBED') handlers.ready()
      })

      return () => room.unsubscribe()
    },
  }
}
