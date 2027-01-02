import type { ComponentProps } from 'react'
import { Calendar } from '@/components/ui/calendar'

export default function CalendarContent(
  props: ComponentProps<typeof Calendar>,
) {
  return (
    <div className='motion-safe:animate-in fade-in-0 duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease)'>
      <Calendar {...props} />
    </div>
  )
}
