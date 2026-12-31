import type {
  CollaborationUIIdentity,
  UIAction,
  UIActionBroadcastPayload,
  UIStateBroadcastPayload,
} from '../../contracts/ui'

export function createUIStatePayload(options: {
  identity: CollaborationUIIdentity
  drawerOpen: boolean
  activeTabId: UIStateBroadcastPayload['state']['activeTabId']
}): UIStateBroadcastPayload {
  const { identity, drawerOpen, activeTabId } = options

  return {
    type: 'ui-state-update',
    userId: identity.userId,
    userName: identity.userName,
    color: identity.color,
    state: {
      drawerOpen,
      activeTabId,
    },
    timestamp: Date.now(),
  }
}

export function createUIActionPayload(
  identity: CollaborationUIIdentity,
  action: UIAction,
): UIActionBroadcastPayload {
  return {
    type: 'ui-action',
    action,
    userId: identity.userId,
    userName: identity.userName,
    color: identity.color,
    timestamp: Date.now(),
  }
}
