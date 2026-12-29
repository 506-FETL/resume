import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { VariantTask } from '@/modules/optimization/store/types'
import { ResponsiveDialogFooter } from '@/components/ui/responsive-dialog'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'

export function GeneratorFooter({
  state,
  canStart,
  startGenerate,
  abort,
  handleOpenChange,
  discarding,
  handleDiscardTask,
  opening,
  handleOpenResult,
  jobId: requestedJobId,
  taskJobId,
  busy,
  retryingOriginal,
}: {
  state: VariantTask
  canStart: boolean
  startGenerate: () => void
  abort: () => void
  handleOpenChange: (open: boolean) => void
  discarding: boolean
  handleDiscardTask: () => void
  opening: boolean
  handleOpenResult: (bindingJobId?: string) => void
  jobId?: string
  taskJobId?: string
  busy: boolean
  retryingOriginal: boolean
}) {
  const localResult = isOfflineResumeId(state.draftResumeId ?? undefined)
  const jobId = localResult ? undefined : requestedJobId

  function footerHint() {
    if (busy) return '这份简历正在生成其他版本，完成后可继续。'
    if (discarding) return '正在丢弃草稿，请稍候…'
    if (state.phase === 'idle')
      return retryingOriginal
        ? '更新原草稿，修改职位描述将另存为新简历'
        : '另存为新简历，原稿不变'
    if (state.phase === 'parsing' || state.phase === 'rewriting')
      return '关闭此窗口后会继续生成'
    if (state.phase === 'success')
      return taskJobId && localResult
        ? '同步到云端后，才能将这份简历用于岗位准备'
        : '新简历已保存，可继续编辑'
    if (!state.draftResumeId || state.draftRevision?.status === 'generating')
      return null

    return '可重新生成或丢弃任务'
  }

  function actions() {
    if (state.phase === 'idle') {
      return (
        <Button type='button' disabled={!canStart} onClick={startGenerate}>
          生成岗位版本
        </Button>
      )
    }

    if (state.phase === 'parsing' || state.phase === 'rewriting') {
      return (
        <>
          <Button type='button' variant='ghost' onClick={abort}>
            取消生成
          </Button>
          <Button
            type='button'
            variant='outline'
            onClick={() => handleOpenChange(false)}
          >
            后台生成
          </Button>
        </>
      )
    }

    if (state.phase === 'error' || state.phase === 'aborted') {
      return (
        <>
          {state.draftResumeId ? (
            <Button
              type='button'
              variant='outline'
              disabled={discarding}
              onClick={handleDiscardTask}
            >
              {discarding && <Spinner />}
              {discarding ? '正在丢弃…' : '丢弃草稿'}
            </Button>
          ) : (
            <Button
              type='button'
              variant='outline'
              onClick={() => handleOpenChange(false)}
            >
              关闭窗口
            </Button>
          )}
          <Button
            type='button'
            disabled={!canStart || discarding}
            onClick={startGenerate}
          >
            {state.phase === 'error' ? '重试' : '重新生成'}
          </Button>
        </>
      )
    }

    return (
      <>
        <Button
          type='button'
          variant='outline'
          disabled={discarding || opening}
          onClick={handleDiscardTask}
        >
          {discarding && <Spinner />}
          {discarding ? '正在丢弃…' : '丢弃'}
        </Button>
        <Button
          type='button'
          disabled={!state.draftResumeId || opening || discarding}
          onClick={() => handleOpenResult(jobId)}
        >
          {opening && <Spinner />}
          {opening
            ? jobId
              ? '正在关联岗位…'
              : '正在打开…'
            : jobId
              ? '用于此岗位并打开'
              : '打开新简历'}
        </Button>
      </>
    )
  }

  return (
    <ResponsiveDialogFooter
      aria-busy={discarding}
      className='shrink-0 gap-3 border-t bg-background px-4 py-4 sm:px-6'
    >
      <div className='flex w-full flex-wrap items-center justify-between gap-2'>
        <p className='text-xs text-muted-foreground'>{footerHint()}</p>
        <div className='ml-auto flex flex-wrap justify-end gap-2'>
          {actions()}
        </div>
      </div>
    </ResponsiveDialogFooter>
  )
}
