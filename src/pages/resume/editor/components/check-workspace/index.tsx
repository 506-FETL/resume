import { cn } from '@/lib/utils'
import LayoutPanel from '../layout-panel'
import { OptionRowsSkeleton } from '@/components/loading-skeleton'
import type { ReactNode } from 'react'
import { useDeferredValue, useEffect, useState } from 'react'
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
  deferBody = false,
  header,
}: {
  deferBody?: boolean
  children: ReactNode
  header: ReactNode
}) {
  const tab = useResumeCheckStore((state) => state.tab)
  const setTab = useResumeCheckStore((state) => state.setTab)
  const reduced = useReducedMotion()
  // 固定高度的手机抽屉先挂载标题和焦点边界，表单在下一次可中断渲染中接上。
  const bodyReady = useDeferredValue(true, !deferBody)
  // 先更新页签选中态。用户已切走时，丢弃还没完成的滑块和字体选项渲染。
  const layoutReady = useDeferredValue(!deferBody || tab === 'layout')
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
        {bodyReady &&
          (['edit', 'layout', 'checks'] as const).map((mode) => {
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
                  {mode === 'layout' && active && layoutReady && (
                    <LayoutPanel />
                  )}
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
