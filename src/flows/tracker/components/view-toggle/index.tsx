import type { ViewMode } from '@/modules/tracker/contracts/jobs'
import { Columns3, List } from 'lucide-react'
import { useRef } from 'react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

const tabClass = 'gap-1.5 px-2 text-[13px] @min-[41rem]/actions:px-2.5'

export function ViewToggle({
  viewMode,
  onChange,
}: {
  viewMode: ViewMode
  onChange?: (value: ViewMode) => void
}) {
  const listTriggerRef = useRef<HTMLButtonElement>(null)
  const boardTriggerRef = useRef<HTMLButtonElement>(null)

  return (
    <Tabs
      value={viewMode}
      className='shrink-0'
      onValueChange={(value) => {
        if (
          !onChange ||
          value === viewMode ||
          (value !== 'list' && value !== 'board')
        )
          return

        const trigger = value === 'list' ? listTriggerRef : boardTriggerRef

        trigger.current?.focus({ preventScroll: true })
        onChange(value)
      }}
    >
      <TabsList>
        <TabsTrigger
          ref={listTriggerRef}
          value='list'
          aria-label='切换到列表视图'
          disabled={!onChange}
          className={tabClass}
        >
          <List data-icon='inline-start' />
          <span className='hidden @min-[33rem]/actions:inline'>列表</span>
        </TabsTrigger>
        <TabsTrigger
          ref={boardTriggerRef}
          value='board'
          aria-label='切换到看板视图'
          disabled={!onChange}
          className={tabClass}
        >
          <Columns3 data-icon='inline-start' />
          <span className='hidden @min-[33rem]/actions:inline'>看板</span>
        </TabsTrigger>
      </TabsList>
    </Tabs>
  )
}
