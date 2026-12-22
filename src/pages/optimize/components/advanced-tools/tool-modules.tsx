import type { ComponentProps } from 'react'
import type { AdvancedToolKey } from '@/modules/optimization/ui/tools/types'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { createDeferredComponent } from '@/components/deferred-content'
import { getToolDefinition } from '@/modules/optimization/ui/tools/config'
import { Workspace } from './presentation/workspace'

export function ToolSkeleton({ tool }: { tool: AdvancedToolKey }) {
  return (
    <LoadingRegion
      className='flex min-h-0 flex-1 flex-col'
      label={'正在加载' + getToolDefinition(tool)?.title}
    >
      {tool === 'formatter' ? (
        <div className='min-h-0 flex-1 overflow-hidden border-t px-4 md:px-8'>
          <div className='mx-auto max-w-3xl divide-y'>
            {[1, 2].map((id) => (
              <div className='space-y-3 py-6' key={id}>
                <Skeleton className='h-5 w-1/3' />
                <Skeleton className='h-4 w-1/4' />
                <Skeleton className='h-12' />
                <Skeleton className='ml-auto h-8 w-24' />
              </div>
            ))}
          </div>
        </div>
      ) : tool === 'ats-preview' ? (
        <div className='flex min-h-0 flex-1 flex-col-reverse overflow-hidden border-t md:flex-row'>
          <div className='flex flex-1 flex-col gap-3 bg-muted/35 p-4 md:p-6'>
            <Skeleton className='h-8 w-full' />
            <Skeleton className='flex-1' />
          </div>
          <div className='space-y-3 border-b p-4 md:w-[32%] md:border-b-0 md:border-l md:p-6'>
            <Skeleton className='h-6 w-24' />
            <Skeleton className='h-3' />
            <Skeleton className='hidden h-44 md:block' />
          </div>
        </div>
      ) : (
        <Workspace
          className='md:grid-cols-[37%_minmax(0,1fr)]'
          side={
            <>
              <Skeleton className='h-5 w-28' />
              <Skeleton className='h-36 md:h-56' />
              <Skeleton className='h-9 w-full' />
            </>
          }
        >
          <Skeleton className='h-6 w-32' />
          {[1, 2, 3].map((i) => (
            <div key={i} className='space-y-3'>
              <Skeleton className='h-4 w-1/3' />
              <Skeleton className='h-4 w-full' />
              <Skeleton className='h-4 w-4/5' />
            </div>
          ))}
        </Workspace>
      )}
    </LoadingRegion>
  )
}

export const AtsPreviewTool = createDeferredComponent<
  ComponentProps<typeof import('./ats-preview').default>
>(
  () => import('./ats-preview'),
  'ATS 预览',
  <ToolSkeleton tool='ats-preview' />,
  { wrapFallback: false },
)

export const FormatterTool = createDeferredComponent<
  ComponentProps<typeof import('./formatter').default>
>(() => import('./formatter'), '修改建议', <ToolSkeleton tool='formatter' />, {
  wrapFallback: false,
})

export const JobDescriptionTool = createDeferredComponent<
  ComponentProps<typeof import('./job-description').default>
>(
  () => import('./job-description'),
  '按岗位改写',
  <ToolSkeleton tool='job-description' />,
  { wrapFallback: false },
)
