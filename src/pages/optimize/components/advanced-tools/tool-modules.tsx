import type { ComponentProps } from 'react'
import type { AdvancedToolKey } from '@/features/optimization-tools/types'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { createDeferredComponent } from '@/components/deferred-content'
import { getToolDefinition } from '@/features/optimization-tools/config'
import { Workspace } from './shared/workspace'

export function ToolSkeleton({ tool }: { tool: AdvancedToolKey }) {
  return (
    <LoadingRegion
      className='flex min-h-0 flex-1 flex-col'
      label={'正在加载' + getToolDefinition(tool)?.title}
    >
      <Workspace
        side={
          <>
            <Skeleton className='h-5 w-28' />
            {tool === 'job-description' ? (
              <Skeleton className='h-48' />
            ) : (
              [1, 2, 3].map((i) => <Skeleton key={i} className='h-10' />)
            )}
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

export const BenchmarkTool = createDeferredComponent<
  ComponentProps<typeof import('./benchmark').default>
>(
  () => import('./benchmark'),
  '岗位内容参考',
  <ToolSkeleton tool='benchmark' />,
  { wrapFallback: false },
)

export const FormatterTool = createDeferredComponent<
  ComponentProps<typeof import('./formatter').default>
>(
  () => import('./formatter'),
  '批量应用建议',
  <ToolSkeleton tool='formatter' />,
  { wrapFallback: false },
)

export const JobDescriptionTool = createDeferredComponent<
  ComponentProps<typeof import('./job-description').default>
>(
  () => import('./job-description'),
  '职位描述比对',
  <ToolSkeleton tool='job-description' />,
  { wrapFallback: false },
)
