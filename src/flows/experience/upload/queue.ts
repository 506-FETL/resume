import {
  archiveCommand,
  archiveTitle,
} from '@/modules/experience/domain/archive-write'
import {
  confirmUploads,
  planUpload,
  type UploadAttempt,
  type UploadConfirmation,
  uploadConfirmation,
  uploadFailure,
} from '@/modules/experience/domain/upload-attempt'
import { createStore } from 'zustand/vanilla'
import { observe } from '@/lib/data/observers'
import { record } from '@/lib/diagnostics'
import {
  ExperienceSourceError,
  type ExperienceSourceReference,
  type ExtractedExperienceFile,
} from '@/modules/experience/contracts/types'
import { experienceError } from '../library/utils'
import type { persistExperienceUpload } from './persist'

export type UploadTab = 'files' | 'paste'

export interface UploadJob {
  tab: UploadTab
  operationId: string
  name: string
  archiveName?: string
  attempt: UploadAttempt
  expectedRevision?: string
  expectedName?: string
  file?: File
  text?: string
  extracted?: ExtractedExperienceFile
  status:
    | 'queued'
    | 'reading'
    | 'saving'
    | 'ready'
    | 'failed'
    | 'unknown'
    | 'cancelled'
  error?: string
}

interface QueueState {
  jobs: UploadJob[]
  saving: boolean
  title: string
  text: string
  originalName?: string
  originalRevision?: string
  conflictingName?: string
}

interface UploadQueueOptions {
  sourceId?: string
  sourceName?: string
  generation: () => number
  invalidate: (sourceId: string) => void
  persist: typeof persistExperienceUpload
}

export function createUploadQueue({
  sourceId,
  sourceName,
  generation,
  invalidate,
  persist,
}: UploadQueueOptions) {
  const ownerGeneration = generation()
  const current = () => generation() === ownerGeneration
  const reading = new Map<string, AbortController>()

  const store = createStore<QueueState>()(() => ({
    jobs: [],
    saving: false,
    title: sourceName ?? '',
    originalName: sourceName,
    text: '',
  }))

  function pasteTitle(draft: QueueState) {
    return archiveTitle(
      sourceId,
      draft.title,
      draft.conflictingName ?? draft.originalName,
    )
  }

  function matchesDraft(job: UploadJob, draft: QueueState) {
    const { name, expectedName } = pasteTitle(draft)

    return (
      job.tab === 'paste' &&
      job.text === draft.text &&
      job.name === name &&
      job.expectedName === expectedName
    )
  }

  function addFiles(files: File[], archiveName = sourceName) {
    const added = files.map(
      (file): UploadJob => ({
        tab: 'files',
        operationId: crypto.randomUUID(),
        name: file.name.slice(0, 160),
        archiveName,
        expectedRevision: store.getState().originalRevision,
        file,
        status: 'queued',
        attempt: 'initial',
      }),
    )

    store.setState(({ jobs }) => ({ jobs: [...jobs, ...added] }))
  }

  function select(tab: UploadTab): UploadJob[] {
    const draft = store.getState()

    if (tab === 'files')
      return draft.jobs.filter((job) => job.file && job.status !== 'ready')

    if (!draft.text.trim()) return []

    const pending = draft.jobs.find(
      (job) => job.status !== 'ready' && matchesDraft(job, draft),
    )

    if (pending) return [pending]

    const job: UploadJob = {
      tab,
      operationId: crypto.randomUUID(),
      ...pasteTitle(draft),
      expectedRevision: draft.originalRevision,
      text: draft.text,
      status: 'queued',
      attempt: 'initial',
    }

    const retained = draft.jobs.filter(
      (item) => item.tab !== 'paste' || item.status === 'unknown',
    )

    store.setState({ jobs: [...retained, job] })

    return [job]
  }

  async function run(
    job: UploadJob,
  ): Promise<ExperienceSourceReference | undefined> {
    const { operationId } = job
    const plan = planUpload(job)

    if (!plan) return

    const controller = new AbortController()
    let extracted = job.extracted

    function update(patch: Partial<UploadJob>) {
      if (!current()) return

      store.setState(({ jobs }) => ({
        jobs: jobs.map((item) =>
          item.operationId === operationId ? { ...item, ...patch } : item,
        ),
      }))
    }

    reading.set(operationId, controller)
    update({ status: 'reading', error: undefined })

    try {
      const command = archiveCommand(
        { operationId, mode: plan.mode },
        sourceId,
        {
          name: job.archiveName ?? job.name,
          expectedRevision: job.expectedRevision,
          ...(job.file
            ? { file: job.file }
            : { text: job.text ?? '', expectedName: job.expectedName }),
        },
      )

      const result = await persist({
        ...command,
        extracted,
        controller,
        onExtracted: (value) => {
          extracted = value
        },
        onSaving: () => {
          if (!current()) controller.abort()

          controller.signal.throwIfAborted()
          // 写入发出后只能等回执，不能把停止等待当成未保存。
          reading.delete(operationId)
          update({ status: 'saving', attempt: 'sent' })
        },
      })

      if (!current()) return

      if (matchesDraft(job, store.getState())) {
        const originalName = sourceId ? result.source.name : undefined

        store.setState({
          text: '',
          title: originalName ?? '',
          originalName,
          conflictingName: undefined,
        })
      }

      update({
        status: 'ready',
        file: undefined,
        extracted: undefined,
        text: undefined,
      })

      // 刷新列表失败不能将已收到回执的写入退回待重试状态。
      observe(
        () => invalidate(result.source.id),
        () => record('projection', 'failed'),
      )

      return {
        sourceId: result.source.id,
        versionId: result.versionId,
        name: result.source.name,
      }
    } catch (cause) {
      if (
        current() &&
        job.expectedName &&
        cause instanceof ExperienceSourceError &&
        cause.code === 'source_name_conflict' &&
        cause.currentName
      )
        store.setState({ conflictingName: cause.currentName })

      const failure = uploadFailure(cause)

      if (current() && sourceId && failure.attempt === 'revision-changed')
        observe(
          () => invalidate(sourceId),
          () => record('projection', 'failed'),
        )

      update({
        ...failure,
        status:
          cause instanceof DOMException && cause.name === 'AbortError'
            ? 'cancelled'
            : failure.status,
        extracted,
        error: experienceError(cause),
      })
    } finally {
      reading.delete(operationId)
    }
  }

  function confirmation(tab: UploadTab, revision?: string | null) {
    return uploadConfirmation(
      store.getState().jobs.filter((job) => job.tab === tab),
      revision,
    )
  }

  async function save(tab: UploadTab, confirmed?: UploadConfirmation) {
    const draft = store.getState()

    if (!current() || draft.saving) return

    const next = confirmUploads(
      draft.jobs.filter((job) => job.tab === tab),
      confirmed,
    )

    if (!next) return
    if (next.kind !== 'none') {
      store.setState(({ jobs }) => ({
        ...(next.kind === 'revision'
          ? { originalRevision: next.revision }
          : {}),
        jobs: jobs.map((job) =>
          next.operationIds.has(job.operationId)
            ? {
                ...job,
                operationId: crypto.randomUUID(),
                expectedRevision:
                  next.kind === 'revision'
                    ? next.revision
                    : job.expectedRevision,
                attempt: 'initial' as const,
                status: 'queued' as const,
              }
            : job,
        ),
      }))
    }

    const selected = select(tab)

    if (!selected.length) return

    store.setState({ saving: true })

    try {
      const queue = selected.entries()
      const completed: (ExperienceSourceReference | undefined)[] = []

      async function processFiles() {
        for (const [index, job] of queue) {
          if (!current()) return

          completed[index] = await run(job)
        }
      }

      // 两个执行者共享同一迭代器，按选择顺序回传本批成功的引用。
      await Promise.all(
        Array.from({ length: Math.min(2, selected.length) }, processFiles),
      )

      if (!current()) return

      const references = completed.filter(
        (reference) => reference !== undefined,
      )

      return { references, complete: references.length === selected.length }
    } finally {
      store.setState({ saving: false })
    }
  }

  return {
    store,
    addFiles,
    confirmation,
    save,
    setText: (text: string) => store.setState({ text }),
    setTitle: (title: string) => store.setState({ title }),
    cancel: (id: string) => reading.get(id)?.abort(),
    remove(id: string) {
      if (store.getState().saving) return

      store.setState(({ jobs }) => ({
        jobs: jobs.filter(
          (job) =>
            job.operationId !== id ||
            job.status === 'unknown' ||
            job.status === 'ready',
        ),
      }))
    },
    reopen(nextName = sourceName, revision?: string | null) {
      store.setState(
        ({ jobs, text, title, originalName, originalRevision }) => ({
          jobs: jobs.filter((job) => job.status !== 'ready'),
          originalRevision:
            text && originalRevision
              ? originalRevision
              : (revision ?? undefined),
          ...(!text && title === (originalName ?? '')
            ? {
                title: nextName ?? '',
                originalName: nextName,
                conflictingName: undefined,
              }
            : {}),
        }),
      )
    },
  }
}
