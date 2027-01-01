import type { ReactNode, MouseEventHandler } from 'react'
import { RecentHeading } from '@/modules/workspace/dashboard/layout'

export default function Header({
  onCreate,
  total,
  children,
}: {
  onCreate: MouseEventHandler<HTMLButtonElement>
  total?: number
  children: ReactNode
}) {
  return (
    <section aria-label='最近简历' className='flex min-w-0 flex-col gap-5'>
      <RecentHeading onCreate={onCreate} total={total} />
      {children}
    </section>
  )
}
