import { PasteFields } from './paste-fields'
import type { UploadTab, UploadJob, ExperienceUploadDialogProps } from './types'
import { UploadJobList } from './upload-job-list'
import { Button } from '@/components/ui/button'
import { UploadPanel } from './upload-panel'
import {
  ResponsiveDialog,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/ui/responsive-dialog'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { ExperienceSourceReference } from '@/modules/experience/contracts/types'
import { ExperienceSourceError } from '@/modules/experience/contracts/types'
import { persistExperienceUpload } from '@/flows/experience/upload/persist'
import { useExperienceSourcesStore } from '@/flows/experience/sources'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { ClipboardPaste, Upload } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { experienceError } from '../../library/utils'

export type { ExperienceUploadDialogProps } from './types'

export function ExperienceUploadDialog(props: ExperienceUploadDialogProps) {
  const generation = useExperienceSourcesStore((state) => state.generation)

  return <UploadDialogContent key={generation} {...props} />
}

function UploadDialogContent({
  open,
  returnFocusTo,
  onOpenChange,
  onComplete,
  initialTab = 'files',
  sourceId,
  sourceName,
}: ExperienceUploadDialogProps) {
  const reduced = useReducedMotion()
  const [tab, setTab] = useState<UploadTab>(initialTab)
  const [title, setTitle] = useState(sourceName ?? '')
  const defaultTitle = sourceName ?? '职业背景与经历'
  const [text, setText] = useState('')
  const [jobs, setJobs] = useState<UploadJob[]>([])
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [fileError, setFileError] = useState<string | null>(null)

  const panelClass = cn(
    'col-start-1 row-start-1 min-w-0 min-h-0 overflow-y-auto overscroll-contain px-5 py-5 md:px-6 data-[state=inactive]:invisible data-[state=inactive]:opacity-0',
    !reduced &&
      'transition-opacity duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease)',
  )

  const onCompleteRef = useRef(onComplete)
  const pasteDraftRef = useRef({ title, text })

  pasteDraftRef.current = { title, text }

  const pendingPaste = jobs.find(
    (job) =>
      job.tab === 'paste' &&
      job.sourceId === sourceId &&
      job.name === (title.trim().slice(0, 160) || defaultTitle) &&
      job.text === text &&
      job.status !== 'ready',
  )

  const unresolvedPaste = jobs.some(
    (job) => job.tab === 'paste' && job.status === 'unknown',
  )

  const canSave =
    tab === 'paste'
      ? !!text.trim()
      : jobs.some((job) => job.file && job.status !== 'ready')

  onCompleteRef.current = onComplete

  // 在浮层隔离背景前移入焦点；切换表单时不再干预用户的光标。
  const focusEntryTab = useCallback(
    (body: HTMLDivElement | null) => {
      body
        ?.querySelector<HTMLButtonElement>(
          `[role="tab"][data-tab-value="${initialTab}"]`,
        )
        ?.focus({ preventScroll: true })
    },
    [initialTab],
  )

  useLayoutEffect(() => {
    if (!open) return

    setTab(initialTab)
    setFileError(null)
    setJobs((previous) => previous.filter((job) => job.status !== 'ready'))
  }, [open, initialTab])

  async function run(job: UploadJob) {
    const generation = useExperienceSourcesStore.getState().generation
    const firstAttempt = job.status === 'queued'

    const sameAccount = () =>
      useExperienceSourcesStore.getState().generation === generation

    const update = (patch: Partial<UploadJob>) => {
      Object.assign(job, patch)

      if (sameAccount())
        setJobs((current) =>
          current.map((item) =>
            item.operationId === job.operationId ? { ...job } : item,
          ),
        )
    }

    update({ controller: new AbortController() })

    try {
      update({ status: 'reading', error: undefined })

      const result = await persistExperienceUpload({
        operationId: job.operationId,
        firstAttempt,
        sourceId: job.sourceId,
        name: job.archiveName ?? job.name,
        extracted: job.extracted,
        file: job.file,
        text: job.text,
        controller: job.controller,
        onExtracted: (extracted) => {
          job.extracted = extracted
        },
        onSaving: () => {
          if (!sameAccount()) job.controller.abort()

          job.controller.signal.throwIfAborted()
          update({ status: 'saving', error: undefined })
        },
      })

      if (!sameAccount()) return

      clearCompletedDraft(job)

      update({
        status: 'ready',
        file: undefined,
        extracted: undefined,
        text: undefined,
      })

      useExperienceSourcesStore.getState().invalidate(result.source.id)

      return {
        sourceId: result.source.id,
        versionId: result.versionId,
        name: result.source.name,
      }
    } catch (cause) {
      update({
        status:
          cause instanceof DOMException && cause.name === 'AbortError'
            ? 'cancelled'
            : cause instanceof ExperienceSourceError &&
                cause.outcome === 'unknown'
              ? 'unknown'
              : 'failed',
        error: experienceError(cause),
      })
    }
  }

  function clearCompletedDraft(job: UploadJob) {
    const draft = pasteDraftRef.current

    if (
      job.file ||
      job.text !== draft.text ||
      job.name !== (draft.title.trim().slice(0, 160) || defaultTitle)
    )
      return

    setText('')
    setTitle(sourceName ?? '')
  }

  function addFiles(files: File[]) {
    const added = files.map(
      (file): UploadJob => ({
        operationId: crypto.randomUUID(),
        tab: 'files',
        sourceId,
        name: file.name.slice(0, 160),
        archiveName: sourceName,
        file,
        status: 'queued',
        controller: new AbortController(),
      }),
    )

    setJobs((current) => [...current, ...added])
  }

  async function save() {
    if (savingRef.current || !canSave) return

    const generation = useExperienceSourcesStore.getState().generation
    let selected = jobs.filter((job) => job.file && job.status !== 'ready')

    if (tab === 'paste') {
      const job: UploadJob = pendingPaste ?? {
        tab: 'paste',
        operationId: crypto.randomUUID(),
        sourceId,
        name: title.trim().slice(0, 160) || defaultTitle,
        text,
        status: 'queued',
        controller: new AbortController(),
      }

      if (!pendingPaste) setJobs((current) => [...current, job])

      selected = [job]
    }

    savingRef.current = true
    setSaving(true)

    try {
      const queue = selected.entries()
      const completed: (ExperienceSourceReference | undefined)[] = []

      async function processFiles() {
        for (const [index, job] of queue) {
          if (useExperienceSourcesStore.getState().generation !== generation)
            return

          completed[index] = await run(job)
        }
      }

      // 文件读取与上传最多同时处理两份，保留列表和最终引用的选择顺序。
      await Promise.all(
        Array.from({ length: Math.min(2, selected.length) }, processFiles),
      )

      if (useExperienceSourcesStore.getState().generation !== generation) return

      const references = completed.filter(
        (reference) => reference !== undefined,
      )

      if (references.length) onCompleteRef.current?.(references)
      if (selected.every((job) => job.status === 'ready')) onOpenChange(false)
    } finally {
      savingRef.current = false

      if (useExperienceSourcesStore.getState().generation === generation)
        setSaving(false)
    }
  }

  const files = jobs.filter((job) => job.tab === 'files')

  return (
    <ResponsiveDialog
      returnFocusTo={returnFocusTo}
      open={open}
      onOpenChange={onOpenChange}
      contentClassName='gap-0 max-h-[85dvh] sm:max-w-[35rem] [--drawer-content-height:auto]! [--drawer-content-max-height:85dvh]!'
    >
      <ResponsiveDialogHeader className='shrink-0 px-5 pt-4 pb-2 md:px-6 md:pr-12 md:pt-5'>
        <ResponsiveDialogTitle className='text-base font-semibold'>
          {sourceId ? '上传新版本' : '添加职业档案'}
        </ResponsiveDialogTitle>
        <ResponsiveDialogDescription className='sr-only'>
          选择文件或粘贴文字，然后保存到职业档案。
        </ResponsiveDialogDescription>
      </ResponsiveDialogHeader>
      <div
        ref={open ? focusEntryTab : undefined}
        className='flex min-h-0 flex-col'
      >
        <Tabs
          className='min-h-0 gap-0'
          value={tab}
          onValueChange={(value) => setTab(value as UploadTab)}
        >
          <TabsList
            variant='line'
            className='w-full shrink-0 justify-start gap-5 border-b px-5 md:px-6 group-data-[orientation=horizontal]/tabs:h-11'
          >
            <TabsTrigger
              className='flex-none px-1'
              value='files'
              disabled={saving}
            >
              <Upload />
              上传文件
            </TabsTrigger>
            <TabsTrigger
              className='flex-none px-1'
              value='paste'
              disabled={saving}
            >
              <ClipboardPaste />
              粘贴文字
            </TabsTrigger>
          </TabsList>
          <div className='grid min-h-0 h-[17.5rem] overflow-hidden'>
            <TabsContent
              value='files'
              forceMount
              inert={tab !== 'files'}
              className={panelClass}
            >
              {fileError && (
                <p
                  role='alert'
                  className='mb-2 wrap-anywhere text-sm text-destructive'
                >
                  {fileError}
                </p>
              )}
              <UploadPanel
                jobs={files}
                single={!!sourceId}
                saving={saving}
                onAccept={addFiles}
                onError={setFileError}
              />
              <UploadJobList jobs={files} saving={saving} setJobs={setJobs} />
            </TabsContent>
            <TabsContent
              value='paste'
              forceMount
              inert={tab !== 'paste'}
              className={cn(panelClass, 'space-y-4')}
            >
              <UploadJobList
                jobs={jobs.filter((job) => job.tab === 'paste')}
                saving={saving}
                setJobs={setJobs}
              />
              <PasteFields
                title={title}
                text={text}
                setTitle={setTitle}
                setText={setText}
                disabled={saving || unresolvedPaste}
              />
            </TabsContent>
          </div>
        </Tabs>
      </div>
      <ResponsiveDialogFooter className='shrink-0 flex-row items-center justify-end gap-2 px-5 py-4 md:px-6 max-md:pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
        {tab === 'files' && files.length > 0 && (
          <span className='mr-auto text-sm text-muted-foreground tabular-nums'>
            共 {files.length} 份
          </span>
        )}
        <Button
          variant='outline'
          disabled={saving}
          onClick={() => onOpenChange(false)}
        >
          取消
        </Button>
        <Button
          className='min-w-20'
          disabled={saving || !canSave}
          onClick={save}
        >
          {saving && <Spinner />}
          {saving
            ? '正在保存'
            : (tab === 'paste' && pendingPaste?.status === 'unknown') ||
                (tab === 'files' &&
                  files.some((job) => job.status === 'unknown'))
              ? '核对并重试保存'
              : '保存'}
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialog>
  )
}
