import type { DashboardTimeline } from '../../insights'
import { FolderKanban, FileText, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { TimelineSkeleton } from '@/modules/workspace/dashboard/skeleton'
import { QuickLinks } from '@/modules/workspace/dashboard/layout'
import { AnimatedContent } from '@/components/motion/animated-content'
import { SHORTCUTS } from '../../const'

const icons = { ai: Sparkles, edit: FileText, apply: FolderKanban }

export default function Entry({
  timeline,
  unavailable,
}: {
  timeline: DashboardTimeline
  unavailable: boolean
}) {
  const { loading, events } = timeline

  return (
    <>
      <section aria-label='最近动态'>
        <h2 className='mb-2 flex min-h-9 items-center text-lg font-semibold'>
          最近动态
        </h2>
        <AnimatedContent
          mode='popLayout'
          animationKey={events.length ? 'ready' : loading ? 'loading' : 'empty'}
        >
          {events.length ? (
            <ol className='divide-y divide-border/70'>
              {events.map((item) => {
                const Icon = icons[item.type]

                return (
                  <li key={item.id}>
                    <Button
                      variant='ghost'
                      asChild
                      className='min-h-11 w-full justify-start gap-2 px-1 text-left font-normal'
                    >
                      <Link to={item.to}>
                        <Icon aria-hidden className='text-muted-foreground' />
                        <span className='min-w-0 truncate'>{item.title}</span>
                        <time
                          dateTime={
                            Number.isFinite(item.timestamp)
                              ? new Date(item.timestamp).toISOString()
                              : undefined
                          }
                          className='ml-auto shrink-0 text-xs text-muted-foreground'
                        >
                          {item.time}
                        </time>
                      </Link>
                    </Button>
                  </li>
                )
              })}
            </ol>
          ) : loading ? (
            <TimelineSkeleton />
          ) : (
            !unavailable && (
              <p className='py-3 text-sm text-muted-foreground'>暂无动态</p>
            )
          )}
          {(unavailable || (loading && events.length > 0)) && (
            <p role='status' className='py-2 text-xs text-muted-foreground'>
              {unavailable
                ? events.length
                  ? '部分动态未能加载'
                  : '暂时无法读取动态'
                : '其余动态正在加载'}
            </p>
          )}
        </AnimatedContent>
      </section>
      <QuickLinks>
        {SHORTCUTS.map(({ title, to, icon: Icon }) => (
          <Button
            key={to}
            asChild
            variant='ghost'
            className='min-w-0 justify-start gap-2 px-1 font-normal'
          >
            <Link to={to}>
              <Icon aria-hidden className='text-muted-foreground' />
              {title}
            </Link>
          </Button>
        ))}
      </QuickLinks>
    </>
  )
}
