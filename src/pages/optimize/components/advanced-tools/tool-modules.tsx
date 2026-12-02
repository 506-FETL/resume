import type { ComponentProps } from 'react'
import { LoadingRegion } from '@/components/loading-skeleton'
import { Skeleton } from '@/components/ui/skeleton'
import { ToolPanelCard, ToolStatsGrid } from './shared/primitives'
import { createDeferredComponent } from '@/components/deferred-content'

function StatsToolSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion label={`正在加载${label}`}>
      <ToolPanelCard>
        <Skeleton className='h-6 w-40' />
        <ToolStatsGrid>
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className='space-y-2'>
              <Skeleton className='h-4 w-3/5' />
              <Skeleton className='h-7 w-12' />
              <Skeleton className='h-3 w-4/5' />
            </div>
          ))}
        </ToolStatsGrid>
      </ToolPanelCard>
    </LoadingRegion>
  )
}

export const AtsPreviewTool = createDeferredComponent<
  ComponentProps<typeof import('./ats-preview').default>
>(
  () => import('./ats-preview'),
  'ATS 预览',
  <StatsToolSkeleton label='ATS 预览' />,
  { wrapFallback: false },
)

export const BenchmarkTool = createDeferredComponent<
  ComponentProps<typeof import('./benchmark').default>
>(
  () => import('./benchmark'),
  '行业对标',
  <StatsToolSkeleton label='行业对标' />,
  { wrapFallback: false },
)

export const FormatterTool = createDeferredComponent<
  ComponentProps<typeof import('./formatter').default>
>(
  () => import('./formatter'),
  '格式检查',
  <StatsToolSkeleton label='格式检查' />,
  { wrapFallback: false },
)

export const JobDescriptionTool = createDeferredComponent<
  ComponentProps<typeof import('./job-description').default>
>(
  () => import('./job-description'),
  '岗位匹配',
  <LoadingRegion label='正在加载岗位匹配'>
    <ToolPanelCard>
      <h2 className='text-base font-semibold leading-6'>岗位描述输入</h2>
      <div className='space-y-2'>
        <span className='text-sm font-medium'>职位描述</span>
        <Skeleton className='h-36 w-full' />
      </div>
      <Skeleton className='ml-auto h-9 w-24' />
    </ToolPanelCard>
  </LoadingRegion>,
  { wrapFallback: false },
)

export const ToolMeta = createDeferredComponent<
  ComponentProps<typeof import('./shared/tool-meta').default>
>(() => import('./shared/tool-meta'), '简历概况', null, { wrapFallback: false })
