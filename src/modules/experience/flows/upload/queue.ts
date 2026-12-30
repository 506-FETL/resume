import {
  archiveCommand,
  archiveTitle,
} from '@/modules/experience/domain/archive-write'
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
  preparing?: AbortController
  revisionConflict?: boolean
  expectedRevision?: string
  expectedName?: string
  file?: File
  text?: string
  extracted?: ExtractedExperienceFile
  status: 'queued' | 'uploading' | 'done' | 'error'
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

  function addFiles(
    files: File[],
    archiveName = sourceName,
    revision?: string | null,
  ) {
    const added = files.map(
      (file): UploadJob => ({
        tab: 'files',
        operationId: crypto.randomUUID(),
        name: file.name.slice(0, 160),
        archiveName,
        expectedRevision: revision ?? store.getState().originalRevision,
        file,
        status: 'queued',
      }),
    )

    store.setState(({ jobs }) => ({ jobs: [...jobs, ...added] }))
  }

  function select(tab: UploadTab): UploadJob[] {
    const draft = store.getState()

    if (tab === 'files')
      return draft.jobs.filter((job) => job.file && job.status !== 'done')

    if (!draft.text.trim()) return []

    const pending = draft.jobs.find(
      (job) => job.status !== 'done' && matchesDraft(job, draft),
    )

    if (pending) return [pending]

    const job: UploadJob = {
      tab,
      operationId: crypto.randomUUID(),
      ...pasteTitle(draft),
      expectedRevision: draft.originalRevision,
      text: draft.text,
      status: 'queued',
    }

    const retained = draft.jobs.filter((item) => item.tab !== 'paste')

    store.setState({ jobs: [...retained, job] })

    return [job]
  }

  async function run(
    job: UploadJob,
  ): Promise<ExperienceSourceReference | undefined> {
    const { operationId } = job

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

    update({
      status: 'uploading',
      preparing: controller,
      error: undefined,
      revisionConflict: false,
    })

    try {
      const command = archiveCommand(operationId, sourceId, {
        name: job.archiveName ?? job.name,
        expectedRevision: job.expectedRevision,
        ...(job.file
          ? { file: job.file }
          : { text: job.text ?? '', expectedName: job.expectedName }),
      })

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
          update({ preparing: undefined })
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
        status: 'done',
        preparing: undefined,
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

      const revisionConflict =
        cause instanceof ExperienceSourceError &&
        cause.code === 'source_version_conflict'

      if (current() && sourceId && revisionConflict)
        observe(
          () => invalidate(sourceId),
          () => record('projection', 'failed'),
        )

      update({
        status: 'error',
        revisionConflict,
        preparing: undefined,
        extracted,
        error: controller.signal.aborted
          ? '已停止，尚未保存'
          : experienceError(cause),
      })
    }
  }

  async function save(tab: UploadTab, revision?: string | null) {
    const draft = store.getState()

    if (!current() || draft.saving) return

    const conflict = draft.jobs.find(
      (job) => job.tab === tab && job.revisionConflict,
    )

    if (conflict) {
      if (!revision || conflict.expectedRevision === revision) return

      store.setState({
        originalRevision: revision,
        jobs: draft.jobs.map((job) =>
          job === conflict
            ? {
                ...job,
                operationId: crypto.randomUUID(),
                expectedRevision: revision,
              }
            : job,
        ),
      })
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
    save,
    setText: (text: string) => store.setState({ text }),
    setTitle: (title: string) => store.setState({ title }),
    remove(id: string) {
      if (store.getState().saving) return

      store.setState(({ jobs }) => ({
        jobs: jobs.filter(
          (job) => job.operationId !== id || job.status === 'done',
        ),
      }))
    },
    reopen(nextName = sourceName, revision?: string | null) {
      store.setState(
        ({ jobs, text, title, originalName, originalRevision }) => ({
          jobs: jobs.filter((job) => job.status !== 'done'),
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
