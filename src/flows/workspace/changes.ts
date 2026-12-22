import {
  broadcast,
  listenLocally,
  sections,
  type Listener,
} from '@/modules/workspace/adapters/changes'

export type { WorkspaceSection } from '@/modules/workspace/adapters/changes'

export function subscribeWorkspaceChanges(listener: Listener) {
  const stop = listenLocally(listener)

  const events = broadcast()

  function receive({ data }: MessageEvent) {
    if (typeof data?.owner !== 'string' || !Array.isArray(data.keys)) return

    const keys = sections.filter((key) => data.keys.includes(key))

    if (keys.length) listener(data.owner, keys)
  }

  events?.addEventListener('message', receive)

  return () => {
    stop()
    events?.removeEventListener('message', receive)
  }
}
