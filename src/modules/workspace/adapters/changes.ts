export const sections = [
  'jobs',
  'ats',
  'trend',
  'versions',
  'weeklyEdits',
] as const

export type WorkspaceSection = (typeof sections)[number]

export type Listener = (owner: string, sections: WorkspaceSection[]) => void

const listeners = new Set<Listener>()
let channel: BroadcastChannel | undefined

export function broadcast() {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined')
    return

  channel ??= new BroadcastChannel('gresume:workspace:changed')

  return channel
}

// 标签间只传失效通知。所有数据都由接收方用自己的会话重新读取。

export function listenLocally(listener: Listener) {
  listeners.add(listener)

  return () => listeners.delete(listener)
}

export function notifyWorkspaceChanges(
  owner: string,
  ...keys: WorkspaceSection[]
) {
  for (const listener of listeners) listener(owner, keys)
  broadcast()?.postMessage({ owner, keys })
}
