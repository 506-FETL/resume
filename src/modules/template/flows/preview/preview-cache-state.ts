import type {
  PrepareResumePreview,
  PreviewPreparation,
  RenderResumePreview,
  ResumePreviewEntry,
  ResumePreviewRequest,
} from './preview-types'
import { create } from 'zustand'
import {
  capturePreviewDate,
  releasePreviewPaper,
  resumePreviewKey,
  resumePreviewVersion,
} from './preview-types'

const MAX_PREVIEWS = 40
const MAX_PREVIEW_BYTES = 32 * 1024 * 1024
const MAX_PENDING_PREVIEWS = 2
const RELEASE_DELAY_MS = 50

interface SharedPreparation {
  source: PreviewPreparation
  controller: AbortController
}

interface PreviewJob {
  key: string
  entry: ResumePreviewEntry
  controller: AbortController
  releaseTimer?: ReturnType<typeof setTimeout>
  render?: RenderResumePreview
}

interface ResumePreviewStore {
  accountId: string | null
  entries: Record<string, ResumePreviewEntry>
  acquire: (request: ResumePreviewRequest) => () => void
  retry: (key: string) => void
  resetAccount: (accountId: string | null) => void
}

export function createResumePreviewStore(
  prepare: PrepareResumePreview,
  accountId: string | null = null,
) {
  const consumers = new Map<string, number>()
  const recent = new Set<string>()
  const latest = new Map<string, string>()
  const jobs = new Map<string, PreviewJob>()
  const preparations = new Map<string, SharedPreparation>()
  let active: PreviewJob | null = null
  let accountGeneration = 0

  return create<ResumePreviewStore>((set, get) => {
    function remove(entries: Record<string, ResumePreviewEntry>, key: string) {
      const entry = entries[key]

      if (entry?.status === 'ready') releasePreviewPaper(entry.paper)

      delete entries[key]
      recent.delete(key)

      if (Object.values(entries).some((item) => item.version === entry.version))
        return 0

      const bytes = preparations.get(entry.version)?.source.bytes ?? 0

      preparations.delete(entry.version)

      if (latest.get(entry.request.resumeId) === entry.version)
        latest.delete(entry.request.resumeId)

      return bytes
    }

    function prune() {
      const entries = { ...get().entries }
      let count = Object.keys(entries).length

      let bytes = Object.values(entries).reduce(
        (total, entry) =>
          total + (entry.status === 'ready' ? entry.paper.bytes : 0),
        0,
      )

      // 同一版本的正文只占一份缓存预算，两种纸页分别计入。
      for (const { source } of preparations.values()) bytes += source.bytes

      for (const key of recent) {
        const entry = entries[key]

        if (consumers.has(key) || jobs.has(key)) continue

        const superseded = latest.get(entry.request.resumeId) !== entry.version

        if (!superseded && count <= MAX_PREVIEWS && bytes <= MAX_PREVIEW_BYTES)
          continue

        bytes -= entry.status === 'ready' ? entry.paper.bytes : 0
        bytes -= remove(entries, key)
        count -= 1
      }

      set({ entries })
    }

    function finish(job: PreviewJob) {
      if (jobs.get(job.key) !== job) return

      clearTimeout(job.releaseTimer)
      jobs.delete(job.key)

      if (active === job) active = null

      prune()
      pump()
    }

    function renderNext() {
      if (active) return

      const ready = [...jobs.values()].filter(
        (candidate) => candidate.render && consumers.has(candidate.key),
      )

      const job =
        ready.find((item) => !item.entry.request.thumbnail) ?? ready[0]

      if (!job?.render) return

      const { key, entry } = job

      active = job

      set((state) => ({
        entries: {
          ...state.entries,
          [key]: { ...entry, status: 'generating' },
        },
      }))

      job
        .render(
          !!entry.request.thumbnail,
          job.controller.signal,
          entry.attempt > 0,
        )
        .then((paper) => {
          if (active !== job || job.controller.signal.aborted) {
            releasePreviewPaper(paper)

            return
          }

          set((state) => ({
            entries: {
              ...state.entries,
              [key]: { ...entry, status: 'ready', paper },
            },
          }))
        })
        .catch(() => {
          if (active !== job || job.controller.signal.aborted) return

          set((state) => ({
            entries: { ...state.entries, [key]: { ...entry, status: 'error' } },
          }))
        })
        .finally(() => finish(job))
    }

    function discardPreparation(job: PreviewJob) {
      const entries = { ...get().entries }

      // 已发出取消信号后再次进入视口，需要用原请求重新排队。
      if (consumers.has(job.key)) entries[job.key] = job.entry
      else remove(entries, job.key)

      set({ entries })
      finish(job)
    }

    function prepareNext(key: string, entry: ResumePreviewEntry) {
      const job: PreviewJob = {
        key,
        entry,
        controller: new AbortController(),
      }

      jobs.set(key, job)

      set((state) => ({
        entries: {
          ...state.entries,
          [key]: { ...entry, status: 'preparing' },
        },
      }))

      // 同版共用正文、模板和排版模块。两种纸页独立生成和重试。
      const { version } = entry
      let preparation = preparations.get(version)

      if (!preparation) {
        const controller = new AbortController()

        preparation = {
          controller,
          source: prepare(entry.request, controller.signal),
        }

        preparations.set(version, preparation)
      }

      if (!entry.request.thumbnail)
        preparation.source.warmFont(job.controller.signal)

      preparation.source.ready
        .then((render) => {
          if (jobs.get(key) !== job) return

          if (job.controller.signal.aborted) return discardPreparation(job)

          job.render = render
          pump()
        })
        .catch(() => {
          if (jobs.get(key) !== job) return

          const discard = job.controller.signal.aborted || !consumers.has(key)

          // 任一分支失败后，停止仍在等待正文的并行任务。
          if (preparations.get(version) === preparation) {
            preparations.delete(version)
            preparation.controller.abort()
          }

          job.controller.abort()

          if (discard) return discardPreparation(job)

          set((state) => ({
            entries: { ...state.entries, [key]: { ...entry, status: 'error' } },
          }))

          finish(job)
        })
    }

    function pump() {
      renderNext()

      const queued = Object.entries(get().entries)
        .filter(
          ([key, entry]) => entry.status === 'queued' && consumers.has(key),
        )
        .sort(
          ([, a], [, b]) =>
            Number(!!a.request.thumbnail) - Number(!!b.request.thumbnail),
        )

      for (const [key, entry] of queued) {
        // 放大已有缩略图不新增正文读取，无需等待其他卡片的慢请求。
        if (
          jobs.size >= MAX_PENDING_PREVIEWS &&
          !preparations.has(entry.version)
        )
          continue

        prepareNext(key, entry)
      }
    }

    return {
      accountId,
      entries: {},
      acquire(input) {
        const request = capturePreviewDate(input)

        if (request.accountId !== get().accountId) return () => undefined

        const version = resumePreviewVersion(request)
        const key = resumePreviewKey(request, version)
        const generation = accountGeneration

        clearTimeout(jobs.get(key)?.releaseTimer)
        consumers.set(key, (consumers.get(key) ?? 0) + 1)
        recent.delete(key)
        recent.add(key)
        latest.set(request.resumeId, version)

        if (!get().entries[key]) {
          set((state) => ({
            entries: {
              ...state.entries,
              [key]: { request, version, attempt: 0, status: 'queued' },
            },
          }))
        }

        prune()
        pump()

        return () => {
          if (generation !== accountGeneration) return

          const remaining = (consumers.get(key) ?? 1) - 1

          if (remaining > 0) consumers.set(key, remaining)
          else consumers.delete(key)

          const job = jobs.get(key)

          if (!remaining && job && active !== job) {
            // 卡片重挂后要等下一次可见性回调，短暂离开时仍可接续同一请求。
            job.releaseTimer = setTimeout(() => {
              if (job.render) return discardPreparation(job)

              // 云端读取支持取消，IndexedDB 和共享模板需等准备真正结束再释放并发位。
              job.controller.abort()

              const stillNeeded = [...consumers.keys()].some(
                (other) => get().entries[other]?.version === version,
              )

              if (!stillNeeded) {
                preparations.get(version)?.controller.abort()
                preparations.delete(version)
              }
            }, RELEASE_DELAY_MS)
          } else if (!remaining && get().entries[key]?.status === 'queued') {
            const entries = { ...get().entries }

            remove(entries, key)
            set({ entries })
          }

          prune()
          pump()
        }
      },
      retry(key) {
        const entry = get().entries[key]

        if (entry?.status !== 'error') return

        set((state) => ({
          entries: {
            ...state.entries,
            [key]: { ...entry, attempt: entry.attempt + 1, status: 'queued' },
          },
        }))

        pump()
      },
      resetAccount(nextAccountId) {
        if (nextAccountId === get().accountId) return

        accountGeneration += 1

        jobs.forEach((job) => {
          clearTimeout(job.releaseTimer)
          job.controller.abort()
        })

        jobs.clear()
        preparations.forEach(({ controller }) => controller.abort())
        preparations.clear()
        active = null

        Object.values(get().entries).forEach((entry) => {
          if (entry.status === 'ready') releasePreviewPaper(entry.paper)
        })

        consumers.clear()
        recent.clear()
        latest.clear()
        set({ accountId: nextAccountId, entries: {} })
      },
    }
  })
}
