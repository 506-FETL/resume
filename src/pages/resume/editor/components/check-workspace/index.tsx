import { cn } from '@/lib/utils'
import LayoutPanel from '../layout-panel'
import { OptionRowsSkeleton } from '@/components/loading-skeleton'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { createDeferredComponent } from '@/components/deferred-content'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { DURATION, EASE } from '@/lib/motion'
import { useResumeCheckStore } from '../../store/checks'

const CheckPanel = createDeferredComponent(
  () => import('../check-panel'),
  '检查面板',
  <OptionRowsSkeleton label='正在加载检查面板' />,
  { wrapFallback: false },
)

export default function CheckWorkspace({
  children,
  header,
}: {
  children: ReactNode
  header: ReactNode
}) {
  const tab = useResumeCheckStore((state) => state.tab)
  const setTab = useResumeCheckStore((state) => state.setTab)
  const reduced = useReducedMotion()
  const [checksVisited, setChecksVisited] = useState(tab === 'checks')

  useEffect(() => {
    if (tab === 'checks') setChecksVisited(true)
  }, [tab])

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as 'edit' | 'layout' | 'checks')}
      className='min-h-0 flex-1 gap-0'
      data-resume-check-workspace
    >
      {header}
      <div className='@container/panel relative min-h-0 flex-1 overflow-hidden'>
        {(['edit', 'layout', 'checks'] as const).map((mode) => {
          const active = tab === mode

          return (
            <TabsContent key={mode} forceMount value={mode} asChild>
              <motion.div
                inert={!active}
                aria-hidden={!active}
                initial={false}
                animate={{ opacity: active ? 1 : 0 }}
                transition={{
                  duration: reduced || !active ? 0 : DURATION.fast,
                  ease: EASE.out,
                }}
                className={cn(
                  'absolute inset-0 min-h-0 data-[state=inactive]:invisible',
                  mode === 'layout'
                    ? 'overflow-y-auto overscroll-contain'
                    : 'flex flex-col overflow-hidden',
                )}
              >
                {mode === 'edit' && children}
                {mode === 'layout' && active && <LayoutPanel />}
                {mode === 'checks' && (checksVisited || active) && (
                  <CheckPanel />
                )}
              </motion.div>
            </TabsContent>
          )
        })}
      </div>
    </Tabs>
  )
}
