import { useCallback, type MouseEventHandler, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { CloudUpload, GitBranch, LayoutTemplate, Plus } from 'lucide-react'
import { LibraryHeading } from '@/flows/resume/first-open/library'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import useResumeListStore from '@/store/resume-library'
import useJdVariantStore from '@/flows/optimization/variants'

export default function HeadBars({
  authPending,
  onCreate,
  pending,
  showTemplates,
  offlineCount,
  resultsRef,
  emptyLibrary,
}: {
  authPending: boolean
  onCreate: MouseEventHandler<HTMLButtonElement>
  pending: number
  showTemplates: boolean
  offlineCount: number
  resultsRef: RefObject<HTMLDivElement | null>
  emptyLibrary: boolean
}) {
  const libraryCountsError = useResumeListStore((s) => s.libraryCountsError)
  const libraryCountsLoading = useResumeListStore((s) => s.libraryCountsLoading)
  const loadLibraryCounts = useResumeListStore((s) => s.loadLibraryCounts)
  const setShowSyncDialog = useResumeListStore((s) => s.setShowSyncDialog)
  const setDerivedJobsOpen = useResumeListStore((s) => s.setDerivedJobsOpen)

  const syncButtonRef = useCallback(
    (button: HTMLButtonElement | null) => {
      if (!button) return

      // 用户可能先关窗，上传成功后按钮才消失。已移到别处的焦点保持不变。
      return () => {
        if (document.activeElement === button)
          resultsRef.current?.focus({ preventScroll: true })
      }
    },
    [resultsRef],
  )

  const running = useJdVariantStore((s) =>
    Object.values(s.tasks).some(
      (task) => task.phase === 'parsing' || task.phase === 'rewriting',
    ),
  )

  return (
    <div>
      <LibraryHeading>
        {!authPending && (pending > 0 || running) && (
          <Button
            variant='ghost'
            onClick={() => setDerivedJobsOpen(true)}
            className='max-lg:size-9 max-[360px]:size-8!'
            title='岗位版本任务'
            aria-label='岗位版本任务'
          >
            <GitBranch />
            <span className='max-lg:sr-only'>岗位版本任务</span>
          </Button>
        )}
        {offlineCount > 0 && (
          <Button
            ref={syncButtonRef}
            variant='ghost'
            className='text-muted-foreground max-lg:size-9 max-[360px]:size-8! sm:text-[13px]'
            onClick={(event) => {
              // WebKit 点按按钮时不会自动聚焦，须在弹窗记录入口之前设置。
              event.currentTarget.focus({ preventScroll: true })
              setShowSyncDialog(true)
            }}
            title={`同步本地简历 (${offlineCount})`}
          >
            <CloudUpload />
            <span className='max-lg:sr-only'>
              同步本地简历 ({offlineCount})
            </span>
          </Button>
        )}
        {showTemplates && (
          <Button
            asChild
            variant='outline'
            className='max-sm:size-9 max-[360px]:size-8! sm:px-3'
          >
            <Link to='/template' aria-label='浏览简历模板' title='浏览简历模板'>
              <LayoutTemplate />
              <span className='max-sm:sr-only'>浏览模板</span>
            </Link>
          </Button>
        )}
        {!emptyLibrary && (
          <Button
            data-create-entry='choose'
            disabled={authPending}
            onClick={onCreate}
            className='max-[360px]:px-1.5 sm:px-4'
          >
            <Plus />
            创建简历
          </Button>
        )}
      </LibraryHeading>
      <AnimatedContent animationKey={libraryCountsError ? 'error' : 'ready'}>
        {libraryCountsError && (
          <div
            role='alert'
            className='mt-2 flex items-center gap-2 text-xs text-muted-foreground'
          >
            <span>简历数量读取失败，仍可浏览简历。</span>
            <Button
              variant='outline'
              size='sm'
              disabled={libraryCountsLoading}
              onClick={() => loadLibraryCounts()}
            >
              重试统计
            </Button>
          </div>
        )}
      </AnimatedContent>
    </div>
  )
}
