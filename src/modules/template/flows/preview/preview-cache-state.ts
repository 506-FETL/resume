import { ComponentLoadError } from '@/lib/loading/load-component'
import type {
  PrepareResumePreview,
  ResumePreviewEntry,
  ResumePreviewRequest,
} from './preview-types'
import { create } from 'zustand'
import { capturePreviewDate, resumePreviewKey } from './preview-types'

interface ResumePreviewStore {
  entries: Record<string, ResumePreviewEntry>
  acquire: (request: ResumePreviewRequest) => () => void
  retry: (key: string) => void
}

export function createResumePreviewStore(prepare: PrepareResumePreview) {
  let active: AbortController | undefined

  return create<ResumePreviewStore>((set, get) => {
    function save(entries: ResumePreviewStore['entries']) {
      // 键按最近一次进入视口的顺序排列，仍在展示的纸页不能释放。
      const keys = Object.keys(entries)
      let excess = keys.length - 20

      for (const key of keys) {
        if (excess <= 0) break

        const entry = entries[key]

        if (entry.users || entry.status !== 'ready') continue

        delete entries[key]
        excess--
      }

      set({ entries })
    }

    async function next() {
      if (active) return

      const queued = Object.entries(get().entries).filter(
        ([, entry]) => entry.status === 'queued',
      )

      const job =
        queued.find(([, entry]) => !entry.request.thumbnail) ?? queued[0]

      if (!job) return

      const [key, entry] = job
      const { request } = entry

      active = new AbortController()

      const { signal } = active

      set({
        entries: {
          ...get().entries,
          [key]: { ...entry, status: 'generating' },
        },
      })

      try {
        const other =
          get().entries[
            resumePreviewKey({ ...request, thumbnail: !request.thumbnail })
          ]

        const render = other?.render ?? (await prepare(request, signal))

        signal.throwIfAborted()

        const paper = await render(!!request.thumbnail, signal, entry.retry)

        signal.throwIfAborted()

        save({
          ...get().entries,
          [key]: { ...get().entries[key], status: 'ready', paper, render },
        })
      } catch (error) {
        if (signal.aborted) return

        const entries = { ...get().entries }

        if (entries[key].users)
          entries[key] = {
            ...entries[key],
            status: 'error',
            reload: error instanceof ComponentLoadError,
          }
        else delete entries[key]

        set({ entries })
      } finally {
        active = undefined
        next()
      }
    }

    return {
      entries: {},
      acquire(input) {
        const request = capturePreviewDate(input)
        const key = resumePreviewKey(request)
        const entries = { ...get().entries }
        const current = entries[key]

        delete entries[key]

        entries[key] = current
          ? { ...current, users: current.users + 1 }
          : { request, users: 1, retry: false, status: 'queued' }

        save(entries)
        next()

        return () => {
          const entries = { ...get().entries }
          const entry = entries[key]

          if (!entry) return

          if (entry.users > 1 || entry.status === 'ready')
            entries[key] = { ...entry, users: entry.users - 1 }
          else if (
            entry.status === 'generating' &&
            entries[
              resumePreviewKey({ ...request, thumbnail: !request.thumbnail })
            ]?.users
          ) {
            // 缩略图退场时，放大预览仍会复用这次正文和模板读取。
            entries[key] = { ...entry, users: 0 }
          } else {
            if (entry.status === 'generating') active?.abort()

            delete entries[key]
          }

          save(entries)
        }
      },
      retry(key) {
        const entry = get().entries[key]

        if (entry?.status !== 'error') return

        set({
          entries: {
            ...get().entries,
            [key]: { ...entry, status: 'queued', retry: true },
          },
        })

        next()
      },
    }
  })
}
