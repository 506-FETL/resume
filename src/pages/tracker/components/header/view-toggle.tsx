import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import { Kanban, List } from 'lucide-react'
import { useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import useTrackerStore from '../../store'

export function ViewToggle() {
  const listTriggerRef = useRef<HTMLButtonElement>(null)
  const boardTriggerRef = useRef<HTMLButtonElement>(null)

  const { viewMode, setViewMode } = useTrackerStore(
    useShallow((state) => ({
      viewMode: state.viewMode,
      setViewMode: state.setViewMode,
    })),
  )

  return (
    <Tabs
      value={viewMode}
      className='shrink-0'
      onValueChange={(value) => {
        if (!value || value === viewMode) return

        const trigger = value === 'list' ? listTriggerRef : boardTriggerRef

        trigger.current?.focus({ preventScroll: true })
        setViewMode(value as ViewMode)
      }}
    >
      <TabsList className='h-10 rounded-xl bg-[#f2f2f6] p-1 dark:bg-muted'>
        <TabsTrigger
          ref={listTriggerRef}
          value='list'
          aria-label='切换到列表视图'
          className='gap-2 rounded-lg @min-[41rem]/actions:px-4'
        >
          <List data-icon='inline-start' />
          <span className='hidden @min-[33rem]/actions:inline'>列表</span>
        </TabsTrigger>
        <TabsTrigger
          ref={boardTriggerRef}
          value='board'
          aria-label='切换到看板视图'
          className='gap-2 rounded-lg @min-[41rem]/actions:px-4'
        >
          <Kanban data-icon='inline-start' />
          <span className='hidden @min-[33rem]/actions:inline'>看板</span>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}
