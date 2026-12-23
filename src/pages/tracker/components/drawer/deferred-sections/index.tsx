import { createDeferredComponent } from '@/components/deferred-content'
import { CalendarSkeleton } from '@/components/loading-skeleton'
import { loadComponent } from '@/lib/load-component'
import { EditPlaceholder } from '../edit-placeholder'
import type { ComponentProps } from 'react'

export const DrawerStageDetail = createDeferredComponent<
  ComponentProps<typeof import('../stage-detail').default>
>(() => import('../stage-detail'), '阶段详情')

export const DrawerEditForm = createDeferredComponent<
  ComponentProps<typeof import('../edit-form').default>
>(
  loadComponent(() => import('../edit-form'), 'default'),
  '职位编辑表单',
  (props) => <EditPlaceholder {...props} />,
  { wrapFallback: false },
)

export const TrackerCalendar = createDeferredComponent<
  ComponentProps<typeof import('@/components/ui/calendar').Calendar>
>(
  () =>
    import('@/components/ui/calendar').then(({ Calendar }) => ({
      default: Calendar,
    })),
  '日期选择器',
  <CalendarSkeleton />,
  { wrapFallback: false },
)
