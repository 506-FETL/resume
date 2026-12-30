import { backgroundFailure } from '@/lib/diagnostics'
import type { RealtimeChannel } from '@supabase/supabase-js'
import type { CommentRealtimeAccess } from '../../contracts/protocol'
import type {
  CommentRealtimeCallbacks,
  CommentRealtimeInvalidation,
  CommentUpdates,
} from '../../contracts/session'
import supabase from '@/lib/transport/supabase/client'

function readInvalidation(value: unknown): CommentRealtimeInvalidation | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null

  const payload = value as Record<string, unknown>

  if (payload.schemaVersion !== undefined && payload.schemaVersion !== 1)
    return null

  const eventSeq = Number(payload.eventSeq)

  if (
    !Number.isInteger(eventSeq) ||
    eventSeq < 0 ||
    typeof payload.type !== 'string'
  )
    return null

  return { schemaVersion: 1, eventSeq, type: payload.type }
}

export class ResumeCommentRealtimeSubscription implements CommentUpdates {
  private channel: RealtimeChannel | null = null

  connect(
    { topic }: CommentRealtimeAccess,
    callbacks: CommentRealtimeCallbacks,
  ) {
    this.disconnect()
    callbacks.onStatusChange('connecting')

    const channel = supabase.channel(topic)

    this.channel = channel

    channel
      .on('broadcast', { event: 'invalidate' }, (message) => {
        if (channel !== this.channel) return

        const invalidation = readInvalidation(message.payload)

        if (!invalidation) {
          callbacks.onProtocolMismatch()

          return
        }

        callbacks.onInvalidation(invalidation)
      })
      .subscribe((status) => {
        if (channel !== this.channel) return
        if (status === 'SUBSCRIBED') {
          callbacks.onStatusChange('live')

          return
        }
        if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          callbacks.onStatusChange('offline')
        }
      })
  }

  disconnect() {
    if (!this.channel) return

    const channel = this.channel

    this.channel = null
    supabase.removeChannel(channel).catch(backgroundFailure.cleanup)
  }
}
