const sections = ['jobs', 'ats', 'trend', 'versions', 'weeklyEdits'] as const

export type WorkspaceSection = (typeof sections)[number]

type Listener = (owner: string, sections: WorkspaceSection[]) => void

const listeners = new Set<Listener>()
let channel: BroadcastChannel | undefined

function broadcast() {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined')
    return

  channel ??= new BroadcastChannel('gresume:workspace:changed')

  return channel
}

// 标签间只传失效通知。所有数据都由接收方用自己的会话重新读取。
export function subscribeWorkspaceChanges(listener: Listener) {
  listeners.add(listener)

  const events = broadcast()

  function receive({ data }: MessageEvent) {
    if (typeof data?.owner !== 'string' || !Array.isArray(data.keys)) return

    const keys = sections.filter((key) => data.keys.includes(key))

    if (keys.length) listener(data.owner, keys)
  }

  events?.addEventListener('message', receive)

  return () => {
    listeners.delete(listener)
    events?.removeEventListener('message', receive)
  }
}

export function notifyWorkspaceChanges(
  owner: string,
  ...keys: WorkspaceSection[]
) {
  for (const listener of listeners) listener(owner, keys)
  broadcast()?.postMessage({ owner, keys })
}
