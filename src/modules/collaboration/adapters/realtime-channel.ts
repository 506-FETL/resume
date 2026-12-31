import type {
  CollaborationUIChannel,
  CollaborationRoom,
  CollaborationUIIdentity,
  UIActionBroadcastPayload,
  UIStateBroadcastPayload,
} from '../contracts/ui'
import {
  createUIActionPayload,
  createUIStatePayload,
} from './ui-channel/channel'
import {
  COLLAB_UI_ACTION_EVENT,
  COLLAB_UI_STATE_EVENT,
} from './ui-channel/constants'

interface ChannelOptions {
  room: CollaborationRoom
  identity: CollaborationUIIdentity
  broadcastState: () => void
  onRemoteUserLeave: (userId: number) => void
  onRemoteState: (payload: UIStateBroadcastPayload) => void
  onRemoteAction: (payload: UIActionBroadcastPayload) => void
}

export function openCollaborationChannel(
  options: ChannelOptions,
): CollaborationUIChannel {
  const { room, identity } = options

  room.ui = {
    join: options.broadcastState,
    leave: options.onRemoteUserLeave,
    state: options.onRemoteState,
    action: options.onRemoteAction,
  }

  return {
    sendState(state) {
      room.send({
        event: COLLAB_UI_STATE_EVENT,
        payload: createUIStatePayload({ identity, ...state }),
      })
    },
    sendAction(action) {
      room.send({
        event: COLLAB_UI_ACTION_EVENT,
        payload: createUIActionPayload(identity, action),
      })
    },
    close() {
      room.ui = undefined
    },
  }
}
