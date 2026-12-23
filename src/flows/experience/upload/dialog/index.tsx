import { PasteFields } from './paste-fields'
import type { ExperienceUploadDialogProps } from './types'
import { createUploadQueue, type UploadTab } from '../queue'
import { useStore } from 'zustand'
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
import { persistExperienceUpload } from '@/flows/experience/upload/persist'
import { useExperienceSourcesStore } from '@/flows/experience/sources'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import { ClipboardPaste, Upload } from 'lucide-react'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'

export type { ExperienceUploadDialogProps } from './types'

export function ExperienceUploadDialog(props: ExperienceUploadDialogProps) {
  const generation = useExperienceSourcesStore((state) => state.generation)

  return (
    <UploadDialogContent
      key={generation + '/' + (props.sourceId ?? '')}
      {...props}
    />
  )
}

function UploadDialogContent({
  open,
  returnFocusTo,
  onOpenChange,
  onComplete,
  initialTab = 'files',
  sourceId,
  sourceName,
  sourceRevision,
}: ExperienceUploadDialogProps) {
  const reduced = useReducedMotion()
  const [tab, setTab] = useState<UploadTab>(initialTab)

  const [queue] = useState(() =>
    createUploadQueue({
      sourceId,
      sourceName,
      generation: () => useExperienceSourcesStore.getState().generation,
      invalidate: (id) => useExperienceSourcesStore.getState().invalidate(id),
      persist: persistExperienceUpload,
    }),
  )

  const { jobs, saving, title, text, conflictingName } = useStore(queue.store)
  const [fileError, setFileError] = useState<string | null>(null)

  const panelClass = cn(
    'col-start-1 row-start-1 min-w-0 min-h-0 overflow-y-auto overscroll-contain px-5 py-5 md:px-6 data-[state=inactive]:invisible data-[state=inactive]:opacity-0',
    !reduced &&
      'transition-opacity duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease)',
  )

  const onCompleteRef = useRef(onComplete)
  const sourceNameRef = useRef(sourceName)
  const revisionRef = useRef(sourceRevision)

  const unresolvedPaste = jobs.some(
    (job) => job.tab === 'paste' && job.status === 'unknown',
  )

  const confirmNew = jobs.some(
    (job) => job.tab === tab && job.attempt === 'new-required',
  )

  const changed = jobs.filter(
    (job) => job.tab === tab && job.attempt === 'revision-changed',
  )

  const confirmedRevision =
    changed.length &&
    sourceRevision &&
    changed.every((job) => job.expectedRevision !== sourceRevision)
      ? sourceRevision
      : undefined

  const canSave =
    tab === 'paste'
      ? !!text.trim()
      : jobs.some((job) => job.file && job.status !== 'ready')

  onCompleteRef.current = onComplete
  sourceNameRef.current = sourceName
  revisionRef.current = sourceRevision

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
    queue.reopen(sourceNameRef.current, revisionRef.current)
  }, [open, initialTab, queue])

  async function save() {
    const result = await queue.save(tab, confirmNew, confirmedRevision)

    if (!result) return
    if (result.references.length) onCompleteRef.current?.(result.references)
    if (result.complete) onOpenChange(false)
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
                onAccept={(files) => queue.addFiles(files, sourceName)}
                onError={setFileError}
              />
              <UploadJobList
                jobs={files}
                saving={saving}
                cancel={queue.cancel}
                remove={queue.remove}
              />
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
                cancel={queue.cancel}
                remove={queue.remove}
              />
              {conflictingName && (
                <p role='alert' className='wrap-anywhere text-sm'>
                  资料现名为「{conflictingName}」。清空名称可只保存内容。
                </p>
              )}
              <PasteFields
                title={title}
                text={text}
                setTitle={queue.setTitle}
                setText={queue.setText}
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
          disabled={
            saving || !canSave || (changed.length > 0 && !confirmedRevision)
          }
          onClick={save}
        >
          {saving && <Spinner />}
          {saving
            ? '正在保存'
            : confirmedRevision
              ? '确认基于新版保存'
              : confirmNew
                ? sourceId
                  ? '确认重新上传'
                  : '确认重新新增'
                : (tab === 'paste' && unresolvedPaste) ||
                    (tab === 'files' &&
                      files.some((job) => job.status === 'unknown'))
                  ? '核对并重试保存'
                  : tab === 'paste' &&
                      conflictingName &&
                      title.trim() &&
                      title.trim() !== conflictingName
                    ? '确认改名并保存'
                    : '保存'}
        </Button>
      </ResponsiveDialogFooter>
    </ResponsiveDialog>
  )
}
