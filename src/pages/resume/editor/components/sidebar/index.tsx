import type { ORDERType, VisibilityItemsType } from '@/lib/schema'
import { ArrowRight, ListOrdered } from 'lucide-react'
import { useRef } from 'react'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ITEMS } from '../../const'
import CheckFields from '../check-fields'
import { MobileSortDrawer } from './mobile-sort-drawer'

interface SidebarEditorProps {
  activeTabId: ORDERType
  order: ORDERType[]
  visibilityState: Record<string, boolean>
  onUpdateActiveTabId: (id: ORDERType) => void
  onUpdateOrder: (order: ORDERType[]) => void
  onToggleVisibility: (id: VisibilityItemsType) => void
}

export default function SidebarEditor({
  activeTabId,
  order,
  visibilityState,
  onUpdateActiveTabId,
  onUpdateOrder,
  onToggleVisibility,
}: SidebarEditorProps) {
  const selectorRef = useRef<HTMLButtonElement>(null)

  const sections = order
    .filter(
      (id) => id === 'basics' || id === activeTabId || !visibilityState[id],
    )
    .map((id) => ITEMS.find((item) => item.id === id)!)

  const index = Math.max(
    0,
    sections.findIndex((item) => item.id === activeTabId),
  )

  const active = sections[index]
  const next = sections[index + 1]

  return (
    <>
      <div className='flex shrink-0 items-center gap-2 border-b px-4 py-2 [@container_editor-drawer_(max-height:320px)]:py-0'>
        <Select
          value={active.id}
          onValueChange={(id) => onUpdateActiveTabId(id as ORDERType)}
        >
          <SelectTrigger
            ref={selectorRef}
            aria-label='切换栏目'
            className='min-w-0 flex-1 font-medium'
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position='popper' align='start'>
            {sections.map(({ id, label }) => (
              <SelectItem key={id} value={id} className='min-h-9'>
                {label}
                {visibilityState[id] && '（已隐藏）'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <MobileSortDrawer
          order={order}
          visibilityState={visibilityState}
          onConfirm={onUpdateOrder}
          onToggleVisibility={onToggleVisibility}
          trigger={
            <Button variant='ghost'>
              <ListOrdered />
              管理栏目
            </Button>
          }
        />
      </div>
      <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain'>
        <AnimatedContent animationKey={active.id} className='px-4 py-5'>
          {active.id !== 'basics' && visibilityState[active.id] && (
            <p className='mb-4 text-sm text-muted-foreground'>
              此栏不会显示在简历中，可在“管理栏目”中开启。
            </p>
          )}
          <CheckFields section={active.id}>{active.content}</CheckFields>
        </AnimatedContent>
      </div>
      {next && (
        <div className='flex shrink-0 justify-end border-t px-4 py-2 [@container_editor-drawer_(max-height:320px)]:hidden'>
          <Button
            onClick={() => {
              selectorRef.current?.focus({ preventScroll: true })
              onUpdateActiveTabId(next.id)
            }}
          >
            下一栏 · {next.label}
            <ArrowRight />
          </Button>
        </div>
      )}
    </>
  )
}
