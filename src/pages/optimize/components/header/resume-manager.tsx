import { useRef } from 'react'
import { ChevronDown, FileText } from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useCreationDialog } from '@/modules/resume/creation/hooks/use-creation-dialog'
import CreateResumeCard from '@/modules/resume/creation'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { useIsFetching } from '@tanstack/react-query'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { backgroundFailure } from '@/lib/diagnostics'
import { retryOptionScores } from '../../store/resume-options'
import { ResumeItem } from './resume-item'
import { useResumeManager } from './use-resume-manager'

function ResumeOptionSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion label={label} className='space-y-2'>
      {[1, 2, 3].map((row) => (
        <div
          key={row}
          className='flex items-center gap-2.5 rounded-md border p-2.5 sm:gap-3 sm:p-3'
        >
          <Skeleton className='size-7 shrink-0 sm:size-8' />
          <div className='flex-1 space-y-2'>
            <Skeleton className='h-3 w-1/2' />
            <Skeleton className='h-2.5 w-1/4' />
          </div>
        </div>
      ))}
    </LoadingRegion>
  )
}

export function ResumeManager() {
  const {
    pages,
    authReady,
    loadMore,
    userId,
    open,
    setOpen,
    selectedResumeName,
    selectedResumeId,
    ButtonIcon,
    iconColorClass,
    handleSelect,
  } = useResumeManager()

  const { openCreate, dialogProps } = useCreationDialog()
  const triggerRef = useRef<HTMLButtonElement>(null)

  const scoresLoading =
    useIsFetching(
      { queryKey: ['ats-score-retry', userId] },
      workspaceQueryClient,
    ) > 0

  const reduceMotion = useReducedMotion()

  const groups = [
    { source: 'online', label: '云端简历', page: pages.online },
    { source: 'offline', label: '本地简历', page: pages.offline },
  ] as const

  const empty = groups.every(
    ({ page }) => page.ready && !page.error && !page.items.length,
  )

  const initialLoading =
    !authReady ||
    (groups.every(({ page }) => !page.items.length && !page.error) && !empty)

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild ref={triggerRef}>
        <Button
          variant={selectedResumeId ? 'ghost' : 'default'}
          size={selectedResumeId ? 'sm' : 'default'}
          className={cn(
            'max-w-full',
            selectedResumeId && 'px-2 text-sm font-medium',
          )}
          aria-busy={open && initialLoading}
        >
          <ButtonIcon className={cn(selectedResumeId && iconColorClass)} />
          <span className='truncate'>{selectedResumeName}</span>
          <ChevronDown className='shrink-0 opacity-50' />
        </Button>
      </DialogTrigger>
      <DialogContent
        onCloseAutoFocus={(event) => {
          if (!triggerRef.current?.isConnected) return

          event.preventDefault()
          triggerRef.current.focus({ preventScroll: true })
        }}
        className='max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-125'
        style={reduceMotion ? { animationDuration: '0s' } : undefined}
      >
        <DialogHeader>
          <DialogTitle>选择要优化的简历</DialogTitle>
          <DialogDescription className='sr-only'>
            从已有简历中选择
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className='-mx-2 min-h-0 max-h-[min(350px,55dvh)] px-2'>
          <AnimatedContent
            animationKey={
              initialLoading ? 'loading' : empty ? 'empty' : 'resumes'
            }
          >
            {initialLoading ? (
              <ResumeOptionSkeleton label='正在加载简历列表' />
            ) : (
              <div className='space-y-4'>
                {groups.map(({ label, source, page }) => (
                  <div key={source} className='space-y-2 empty:hidden'>
                    <AnimatedContent
                      animationKey={
                        page.items.length > 0 || page.error ? 'list' : 'idle'
                      }
                      className='space-y-2 empty:hidden'
                    >
                      {(page.items.length > 0 || page.error) && (
                        <p className='text-xs font-medium text-muted-foreground'>
                          {label}
                        </p>
                      )}
                      {page.items.map((item) => (
                        <ResumeItem
                          key={item.resume_id}
                          resume={{
                            display_name: item.display_name || '未命名简历',
                            created_at: item.created_at,
                            isOffline: source === 'offline',
                            isScored:
                              item.report === undefined
                                ? null
                                : Boolean(item.report),
                            overall_score: item.report?.overall_score ?? null,
                          }}
                          isSelected={selectedResumeId === item.resume_id}
                          onSelect={() => handleSelect(item.resume_id, source)}
                        />
                      ))}
                    </AnimatedContent>
                    {page.loading && !page.items.length && (
                      <ResumeOptionSkeleton label={`正在加载${label}`} />
                    )}
                    {(page.error || page.hasMore) && (
                      <div className='flex items-center justify-between gap-3 text-xs text-muted-foreground'>
                        {page.error && (
                          <span role='alert'>{label}加载失败</span>
                        )}
                        <Button
                          variant='outline'
                          size='sm'
                          className='ml-auto'
                          disabled={page.loading}
                          aria-busy={page.loading}
                          onClick={() => loadMore(source)}
                        >
                          {page.error
                            ? '重试'
                            : page.loading
                              ? '正在加载'
                              : `加载更多${label}`}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
                {userId &&
                  pages.online.items.some(
                    (item) => item.report === undefined,
                  ) && (
                    <div
                      role='alert'
                      className='flex items-center justify-between gap-3 text-sm text-muted-foreground'
                    >
                      <p>检测记录加载失败</p>
                      <Button
                        size='sm'
                        variant='outline'
                        aria-label='重试检测记录'
                        disabled={scoresLoading}
                        onClick={() =>
                          retryOptionScores(userId).catch(
                            backgroundFailure.request,
                          )
                        }
                      >
                        重试
                      </Button>
                    </div>
                  )}
                {empty && (
                  <div className='flex min-h-48 flex-col items-center justify-center gap-3 text-muted-foreground'>
                    <FileText className='size-9 opacity-50' aria-hidden />
                    <p>还没有简历</p>
                    <div className='flex flex-wrap justify-center gap-2'>
                      <Button onClick={(event) => openCreate(event)}>
                        创建简历
                      </Button>
                      <Button
                        variant='outline'
                        onClick={(event) => openCreate(event, 'import')}
                      >
                        导入旧简历
                      </Button>
                    </div>
                    <CreateResumeCard
                      hideTrigger
                      {...dialogProps}
                      onCreated={handleSelect}
                    />
                  </div>
                )}
              </div>
            )}
          </AnimatedContent>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
