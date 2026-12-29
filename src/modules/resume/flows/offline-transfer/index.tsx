import { Calendar, FileText } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import AnimatedContent from '@/components/motion/animated-content'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ContentSkeleton } from '@/components/loading-skeleton'
import useResumeListStore from '@/modules/resume/library/store'
import { restoreDialogFocus } from '@/lib/a11y/dialog-focus'
import { formatDate } from '@/utils/date'
import { syncResumes } from './sync'

export default function SyncResumesDialog({
  returnFocusTo,
  resultsRef,
}: {
  returnFocusTo?: HTMLElement | null
  resultsRef?: RefObject<HTMLDivElement | null>
}) {
  const open = useResumeListStore((s) => s.showSyncDialog)
  const setOpen = useResumeListStore((s) => s.setShowSyncDialog)
  const rawOfflineResumes = useResumeListStore((s) => s.offlineResumes)
  const isSyncing = useResumeListStore((s) => s.isSyncing)

  const libraryActive = useResumeListStore((s) => s.libraryActive)

  const auxiliaryRevision = useResumeListStore(
    (state) => state.libraryAuxiliaryRevision,
  )

  const listLoading = useResumeListStore((s) => s.libraryOfflineLoading)
  const listError = useResumeListStore((s) => s.libraryOfflineError)
  const loadOptions = useResumeListStore((s) => s.loadLibraryOfflineOptions)
  const unavailable = libraryActive && (listLoading || Boolean(listError))

  useEffect(() => {
    if (open && libraryActive) loadOptions()
  }, [open, libraryActive, loadOptions, auxiliaryRevision])

  const offlineResumes = useMemo(
    () =>
      rawOfflineResumes.map((r) => ({
        resume_id: r.resume_id,
        display_name: r.display_name || '未命名简历',
        description: r.description,
        type: r.type,
        created_at: r.created_at,
      })),
    [rawOfflineResumes],
  )

  const submissionRef = useRef(0)
  const [issues, setIssues] = useState<Map<string, string>>()
  const [selection, setSelection] = useState<Set<string> | null>(null)

  const selectedIds = useMemo(
    () =>
      offlineResumes
        .map((resume) => resume.resume_id)
        .filter((id) => selection === null || selection.has(id)),
    [offlineResumes, selection],
  )

  useEffect(() => {
    if (!open) {
      submissionRef.current += 1
      setIssues(undefined)
      setSelection(null)

      return
    }
    if (unavailable || (!offlineResumes.length && !selection)) return

    // 只默认选中首次展示的一批。刷新可以缩小选择，不能替用户添加新稿。
    if (!selection || selection.size !== selectedIds.length)
      setSelection(new Set(selectedIds))
  }, [open, unavailable, offlineResumes, selectedIds, selection])

  const handleToggle = (resumeId: string) => {
    const next = new Set(selectedIds)

    if (next.has(resumeId)) next.delete(resumeId)
    else next.add(resumeId)

    setSelection(next)
  }

  const handleToggleAll = () => {
    setSelection(
      new Set(
        selectedIds.length === offlineResumes.length
          ? []
          : offlineResumes.map((item) => item.resume_id),
      ),
    )
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          // 最后一份同步完成会移除表头按钮，直接回到当前列表。
          const target =
            (rawOfflineResumes.length || unavailable) &&
            returnFocusTo?.isConnected
              ? returnFocusTo
              : resultsRef?.current

          restoreDialogFocus(event, target)
        }}
        className='max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-150'
      >
        <DialogHeader>
          <DialogTitle className='text-2xl'>同步本地简历到云端</DialogTitle>
          <DialogDescription className='sr-only'>
            选择要同步到云端的本地简历。
          </DialogDescription>
        </DialogHeader>

        <div className='flex min-h-0 flex-col gap-4'>
          {libraryActive && (
            <AnimatedContent
              animationKey={
                listLoading ? 'loading' : listError ? 'error' : 'ready'
              }
            >
              {listLoading && offlineResumes.length > 0 ? (
                <p role='status' className='sr-only'>
                  正在读取本地简历
                </p>
              ) : listLoading ? (
                <ContentSkeleton
                  label='正在读取本地简历'
                  rows={3}
                  className='px-0'
                />
              ) : listError ? (
                <div
                  role='alert'
                  className='flex items-center justify-between gap-3 text-sm'
                >
                  <p>本地简历读取失败，请重试。</p>
                  <Button
                    variant='outline'
                    size='sm'
                    onClick={() => loadOptions(true)}
                  >
                    重试
                  </Button>
                </div>
              ) : offlineResumes.length === 0 ? (
                <p className='text-sm text-muted-foreground'>
                  没有需要同步的本地简历。
                </p>
              ) : null}
            </AnimatedContent>
          )}
          {/* 全选按钮 */}
          <div className='flex items-center gap-2 border-b pb-2'>
            <Checkbox
              id='select-all'
              checked={
                selectedIds.length === offlineResumes.length &&
                offlineResumes.length > 0
              }
              onCheckedChange={handleToggleAll}
              disabled={isSyncing || unavailable}
            />
            <label
              htmlFor='select-all'
              className='text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer'
            >
              {listLoading || listError
                ? '全选'
                : `全选 (${selectedIds.length}/${offlineResumes.length})`}
            </label>
          </div>

          {/* 简历列表 */}
          <ScrollArea className='min-h-0 max-h-100 pr-4'>
            <div className='flex flex-col gap-3'>
              {offlineResumes.map((resume) => {
                const issue = issues?.get(resume.resume_id)

                const isSelected =
                  selection === null || selection.has(resume.resume_id)

                return (
                  <Card
                    key={resume.resume_id}
                    className={`cursor-pointer transition-[background-color,border-color,box-shadow,color,transform] ${
                      isSelected
                        ? 'border-primary bg-primary/5'
                        : 'hover:border-primary/50'
                    }`}
                    onClick={() =>
                      !isSyncing &&
                      !unavailable &&
                      handleToggle(resume.resume_id)
                    }
                  >
                    <CardHeader className='pb-3'>
                      <div className='flex items-start gap-3'>
                        <div onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            aria-label={`选择${resume.display_name}`}
                            aria-description={issue}
                            checked={isSelected}
                            onCheckedChange={() =>
                              handleToggle(resume.resume_id)
                            }
                            disabled={isSyncing || unavailable}
                          />
                        </div>
                        <FileText className='size-5 text-primary mt-0.5 shrink-0' />
                        <div className='flex-1 min-w-0'>
                          <CardTitle className='text-base truncate'>
                            {resume.display_name}
                          </CardTitle>
                          {resume.description && (
                            <CardDescription className='text-sm mt-1 line-clamp-2'>
                              {resume.description}
                            </CardDescription>
                          )}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className='pt-0 pl-12'>
                      <div className='flex items-center gap-2 text-xs text-muted-foreground'>
                        <Calendar className='size-3' />
                        <span>{formatDate(resume.created_at)}</span>
                        <Badge variant='outline' className='text-xs'>
                          {resume.type}
                        </Badge>
                      </div>
                      {issue && (
                        <p className='mt-2 text-sm' role='status'>
                          {issue}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          </ScrollArea>
        </div>

        <DialogFooter className='flex items-center justify-between sm:justify-between'>
          <p className='text-sm text-muted-foreground'>
            已选择{' '}
            <span className='font-semibold text-foreground'>
              {selectedIds.length}
            </span>{' '}
            个简历
          </p>
          <div className='flex gap-2'>
            <Button
              type='button'
              variant='outline'
              onClick={() => setOpen(false)}
              disabled={isSyncing}
            >
              稍后同步
            </Button>
            <Button
              onClick={async () => {
                const batch = ++submissionRef.current

                setIssues(undefined)

                const result = await syncResumes(selectedIds)

                if (submissionRef.current === batch) setIssues(result)
              }}
              disabled={selectedIds.length === 0 || isSyncing || unavailable}
            >
              {isSyncing ? '同步中...' : `同步 ${selectedIds.length} 个简历`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
