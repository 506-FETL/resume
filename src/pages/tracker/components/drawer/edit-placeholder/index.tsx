import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import { FormSkeleton, LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { EditorLayout, MobileEditorLayout } from '../job-editor/editor-layout'

export function EditPlaceholder({
  embedded,
  onCancel,
  children,
}: {
  embedded?: ViewMode
  onCancel: () => void
  children?: ReactNode
}) {
  const label = '正在加载职位编辑表单'

  if (!embedded)
    return (
      <div className='flex h-full min-h-0 flex-col'>
        <MobileEditorLayout
          actions={
            <>
              <Button
                variant='outline'
                className='h-11'
                autoFocus
                onClick={onCancel}
              >
                取消
              </Button>
              <Button className='h-11' disabled>
                保存
              </Button>
            </>
          }
        >
          {children || <FormSkeleton label={label} className='p-0' />}
        </MobileEditorLayout>
      </div>
    )

  return (
    <EditorLayout
      heading={
        embedded === 'board' && (
          <>
            <h2 className='text-[15px] font-semibold'>编辑职位</h2>
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='关闭编辑'
              className='focus-visible:ring-inset'
              onClick={onCancel}
            >
              <X aria-hidden className='size-[17px]' />
            </Button>
          </>
        )
      }
      identity={
        children ? (
          embedded === 'list' && <h3 className='font-semibold'>编辑职位</h3>
        ) : (
          <>
            <Skeleton className='size-[35px] rounded-lg @min-[43rem]/detail:size-[43px]' />
            <div className='flex h-[60px] flex-1 flex-col justify-center gap-2 @min-[43rem]/detail:h-16'>
              <Skeleton className='h-6 w-3/5' />
              <Skeleton className='h-4 w-2/5' />
            </div>
          </>
        )
      }
      stage={!children && <Skeleton className='h-8 w-20' />}
      actions={
        <>
          <Button variant='ghost' autoFocus onClick={onCancel}>
            取消
          </Button>
          <Button className='min-w-20' disabled>
            保存
          </Button>
        </>
      }
    >
      {children ? (
        <div className='col-span-full'>{children}</div>
      ) : (
        <>
          <LoadingRegion label={label}>
            <Skeleton className='h-8 w-24' />
            <Skeleton className='mt-2 h-32 @min-[43rem]/detail:mt-3 @min-[43rem]/detail:h-[clamp(18rem,45dvh,32rem)]' />
          </LoadingRegion>
          <div className='space-y-5 py-2.5 @min-[43rem]/detail:border-l @min-[43rem]/detail:pl-6'>
            <Skeleton className='hidden h-5 w-16 @min-[43rem]/detail:block' />
            <Skeleton className='h-5 w-4/5' />
            <Skeleton className='h-5 w-3/5' />
            <Skeleton className='h-5 w-4/5' />
            <Skeleton className='h-5 w-full' />
          </div>
        </>
      )}
    </EditorLayout>
  )
}
