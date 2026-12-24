import { createDeferredComponent } from '@/components/deferred-content'
import { CalendarSkeleton } from '@/components/loading-skeleton'
import type { ComponentProps } from 'react'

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
