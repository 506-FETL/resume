import supabase from '@/lib/transport/supabase/client'
import type {
  CollaborationUIChannel,
  CollaborationUIIdentity,
  UIActionBroadcastPayload,
  UIStateBroadcastPayload,
} from '../contracts/ui'
import {
  bindCollaborationUIChannel,
  buildCollaborationUIChannelName,
  createUIActionPayload,
  createUIStatePayload,
  isUIChannelSubscribed,
  trackCollaborationUIChannelPresence,
} from './ui-channel/channel'
import {
  COLLAB_UI_ACTION_EVENT,
  COLLAB_UI_STATE_EVENT,
} from './ui-channel/constants'

interface ChannelOptions {
  roomName: string
  identity: CollaborationUIIdentity
  broadcastState: () => void
  onDisconnect: () => void
  onRemoteUserLeave: (userId: number) => void
  onRemoteState: (payload: UIStateBroadcastPayload) => void
  onRemoteAction: (payload: UIActionBroadcastPayload) => void
}

export function openCollaborationChannel(
  options: ChannelOptions,
): CollaborationUIChannel {
  const { roomName, identity, broadcastState } = options

  const channel = bindCollaborationUIChannel({
    channel: supabase.channel(buildCollaborationUIChannelName(roomName)),
    selfUserId: identity.userId,
    onRemoteUserJoin: broadcastState,
    onRemoteUserLeave: options.onRemoteUserLeave,
    onRemoteState: options.onRemoteState,
    onRemoteAction: options.onRemoteAction,
  })

  let phase: 'waiting' | 'connected' | 'closed' = 'waiting'

  channel.subscribe(async (status) => {
    if (phase === 'closed') return
    if (!isUIChannelSubscribed(status)) {
      if (phase === 'connected') options.onDisconnect()

      phase = 'waiting'

      return
    }

    phase = 'connected'
    await trackCollaborationUIChannelPresence(channel, identity)

    if (phase === 'connected') broadcastState()
  })

  return {
    sendState(state) {
      if (phase === 'connected')
        channel.send({
          type: 'broadcast',
          event: COLLAB_UI_STATE_EVENT,
          payload: createUIStatePayload({ identity, ...state }),
        })
    },
    sendAction(action) {
      if (phase === 'connected')
        channel.send({
          type: 'broadcast',
          event: COLLAB_UI_ACTION_EVENT,
          payload: createUIActionPayload(identity, action),
        })
    },
    close() {
      phase = 'closed'
      channel.unsubscribe()
    },
  }
}
