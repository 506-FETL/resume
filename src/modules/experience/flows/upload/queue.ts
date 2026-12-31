import { createStore } from 'zustand/vanilla'
import { observe } from '@/lib/data/observers'
import { record } from '@/lib/diagnostics'
import {
  ExperienceSourceError,
  type ExperienceSourceReference,
} from '@/modules/experience/contracts/types'
import { experienceError } from '../library/utils'
import type { persistExperienceUpload } from './persist'

export type UploadTab = 'files' | 'paste'

export interface UploadJob {
  tab: UploadTab
  operationId: string
  name: string
  archiveName?: string
  revisionConflict?: boolean
  expectedVersionId?: string
  file?: File
  text?: string
  status: 'queued' | 'uploading' | 'done' | 'error'
  error?: string
}

interface QueueState {
  jobs: UploadJob[]
  saving: boolean
  title: string
  text: string
}

interface UploadQueueOptions {
  sourceId?: string
  sourceName?: string
  invalidate: (sourceId: string) => void
  persist: typeof persistExperienceUpload
}

export function createUploadQueue({
  sourceId,
  sourceName,
  invalidate,
  persist,
}: UploadQueueOptions) {
  const store = createStore<QueueState>()(() => ({
    jobs: [],
    saving: false,
    title: sourceName ?? '',
    text: '',
  }))

  let baseVersion: string | null | undefined

  function addFiles(
    files: File[],
    archiveName = sourceName,
    versionId = baseVersion,
  ) {
    const added = files.map(
      (file): UploadJob => ({
        tab: 'files',
        operationId: crypto.randomUUID(),
        name: file.name.slice(0, 160),
        archiveName,
        file,
        expectedVersionId: versionId ?? undefined,
        status: 'queued',
      }),
    )

    store.setState(({ jobs }) => ({ jobs: [...jobs, ...added] }))
  }

  function refresh(id: string) {
    observe(
      () => invalidate(id),
      () => record('projection', 'failed'),
    )
  }

  async function run(
    job: UploadJob,
  ): Promise<ExperienceSourceReference | undefined> {
    function update(patch: Partial<UploadJob>) {
      store.setState(({ jobs }) => ({
        jobs: jobs.map((item) =>
          item.operationId === job.operationId ? { ...item, ...patch } : item,
        ),
      }))
    }

    update({ status: 'uploading' })

    try {
      if (sourceId && !job.expectedVersionId)
        throw new Error('请刷新后重新选择要更新的版本。')

      const name = job.archiveName ?? job.name

      const result = await persist({
        operationId: job.operationId,
        name,
        ...(job.file ? { file: job.file } : { text: job.text ?? '' }),
        ...(sourceId
          ? {
              target: 'replace',
              sourceId,
              expectedVersionId: job.expectedVersionId!,
              rename: !job.file && name !== sourceName,
            }
          : { target: 'create' }),
      })

      if (job.text && store.getState().text === job.text)
        store.setState({ text: '', title: sourceId ? result.source.name : '' })

      update({ status: 'done', file: undefined, text: undefined })
      refresh(result.source.id)

      return {
        sourceId: result.source.id,
        versionId: result.versionId,
        name: result.source.name,
      }
    } catch (cause) {
      const revisionConflict =
        cause instanceof ExperienceSourceError &&
        cause.code === 'source_version_conflict'

      if (sourceId && revisionConflict) refresh(sourceId)

      update({
        status: 'error',
        revisionConflict,
        error: experienceError(cause),
      })
    }
  }

  async function save(tab: UploadTab, versionId?: string | null) {
    const { saving, jobs, text, title } = store.getState()

    if (saving) return

    let selected = jobs.filter(
      (job) => job.tab === tab && job.status !== 'done',
    )

    if (tab === 'paste') {
      if (!text.trim()) return

      const name = title.trim().slice(0, 160) || sourceName || '职业背景与经历'

      if (selected[0]?.text !== text || selected[0].name !== name)
        selected = [
          {
            tab,
            operationId: crypto.randomUUID(),
            name,
            text,
            expectedVersionId: baseVersion ?? undefined,
            status: 'queued',
          },
        ]
    }

    if (!selected.length) return

    const conflict = selected.find((job) => job.revisionConflict)

    if (conflict) {
      if (!versionId || versionId === conflict.expectedVersionId) return

      baseVersion = versionId
    }

    const batch = selected.map(
      (job): UploadJob => ({
        ...job,
        ...(job.revisionConflict && {
          expectedVersionId: versionId!,
          operationId: crypto.randomUUID(),
        }),
        status: 'queued',
        error: undefined,
        revisionConflict: false,
      }),
    )

    store.setState({
      saving: true,
      jobs: [
        ...jobs.filter((job) => job.tab !== tab || job.status === 'done'),
        ...batch,
      ],
    })

    try {
      const queue = batch.entries()
      const completed: (ExperienceSourceReference | undefined)[] = []

      async function processFiles() {
        for (const [index, job] of queue) completed[index] = await run(job)
      }

      await Promise.all(
        Array.from({ length: Math.min(2, batch.length) }, processFiles),
      )

      const references = completed.filter((value) => value !== undefined)

      return { references, complete: references.length === batch.length }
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
    reopen(nextName = sourceName, versionId?: string | null) {
      const { jobs, text } = store.getState()

      if (!text) {
        sourceName = nextName
        baseVersion = versionId
      }

      store.setState({
        jobs: jobs.filter((job) => job.status !== 'done'),
        ...(!text && { title: nextName ?? '' }),
      })
    },
  }
}
