import { FirstEntry } from '../first-entry'
import { loadAddJob } from '../drawer/add-job/load'
import { createDeferredComponent } from '@/components/deferred-content'
import { Skeleton } from '@/components/ui/skeleton'
import { TrackerContentSkeleton } from '@/app/page-skeletons/tracker'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'

type ViewProps = { jobs: JobApplication[] }

export const BoardView = createDeferredComponent<
  ViewProps & { onBoard: (node: HTMLDivElement | null) => void }
>(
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
  loadAddJob,
  '新增职位表单',
  <FirstEntry>
    <Skeleton className='h-16 w-full' />
    <Skeleton className='h-16 w-full' />
    <Skeleton className='h-10 w-full' />
  </FirstEntry>,
  { wrapFallback: false, revealOnLoad: true },
)
