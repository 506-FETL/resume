import { createDeferredComponent } from '@/components/deferred-content'
import { Skeleton } from '@/components/ui/skeleton'
import { TrackerContentSkeleton } from '@/components/page-skeletons/tracker'
import type { JobApplication } from '@/features/tracker/types'

type ViewProps = { jobs: JobApplication[] }

export const BoardView = createDeferredComponent<ViewProps>(
  () => import('../board'),
  '职位看板',
  <TrackerContentSkeleton viewMode='board' />,
  { wrapFallback: false },
)

export const DesktopList = createDeferredComponent<ViewProps>(
  () => import('../list/desktop'),
  '职位列表',
  <TrackerContentSkeleton viewMode='list' />,
  { wrapFallback: false },
)

export const MobileList = createDeferredComponent<ViewProps>(
  () => import('../list'),
  '职位列表',
  <TrackerContentSkeleton viewMode='list' />,
  { wrapFallback: false },
)

export const FirstJob = createDeferredComponent(
  () => import('../drawer/add-job'),
  '新增职位表单',
  <div
    className='mx-auto w-full max-w-md space-y-6 px-1 pt-4 sm:pt-[8vh]'
    aria-busy='true'
  >
    <h2 className='text-lg font-semibold tracking-tight'>记录第一份意向职位</h2>
    <Skeleton className='h-16 w-full' />
    <Skeleton className='h-16 w-full' />
    <Skeleton className='h-10 w-full' />
  </div>,
  { wrapFallback: false },
)
