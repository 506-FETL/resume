import type { WorkspaceSection } from '../contracts/insights'
import { createObservers, observe } from '@/lib/data/observers'
import { record } from '@/lib/diagnostics'

export const sections = [
  'jobs',
  'ats',
  'trend',
  'versions',
  'weeklyEdits',
] as const satisfies readonly WorkspaceSection[]

type Listener = (owner: string, sections: WorkspaceSection[]) => void

const failed = () => record('projection', 'failed')

const events =
  createObservers<[owner: string, keys: WorkspaceSection[]]>(failed)

let channel: BroadcastChannel | undefined

function broadcast() {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined')
    return

  try {
    channel ??= new BroadcastChannel('gresume:workspace:changed')
  } catch {
    failed()
  }

  return channel
}

// 标签间只传失效通知。所有数据都由接收方用自己的会话重新读取。

export const listenLocally = events.subscribe

export function notifyWorkspaceChanges(
  owner: string,
  ...keys: WorkspaceSection[]
) {
  events.publish(owner, keys)
  observe(() => broadcast()?.postMessage({ owner, keys }), failed)
}

export function subscribeWorkspaceChanges(listener: Listener) {
  const stop = listenLocally(listener)

  const source = broadcast()

  function receive({ data }: MessageEvent) {
    if (typeof data?.owner !== 'string' || !Array.isArray(data.keys)) return

    const keys = sections.filter((key) => data.keys.includes(key))

    if (keys.length) listener(data.owner, keys)
  }

  source?.addEventListener('message', receive)

  return () => {
    stop()
    source?.removeEventListener('message', receive)
  }
}
