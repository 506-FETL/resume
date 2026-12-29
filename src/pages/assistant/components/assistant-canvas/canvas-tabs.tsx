import type { CanvasModel } from '../../types'
import {
  FileText,
  GitBranch,
  ListChecks,
  Pin,
  PinOff,
  Table2,
} from 'lucide-react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import AnimatedContent from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import useAssistantStore from '@/modules/assistant/store'

export function CanvasTabs({ model }: { model: CanvasModel }) {
  const canvasTabPinned = useAssistantStore((s) => s.canvasTabPinned)
  const setCanvasTabPinned = useAssistantStore((s) => s.setCanvasTabPinned)
  const reduceMotion = useReducedMotion()

  return (
    <div className='flex shrink-0 items-center justify-between gap-2 border-b p-2'>
      {/* 内容自适应宽度、左对齐，保持 shadcn 胶囊样式 */}
      <TabsList
        className='min-w-0 max-w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
        onFocusCapture={(event) => {
          if (
            event.target.getAttribute('role') === 'tab' &&
            event.currentTarget.scrollWidth > event.currentTarget.clientWidth
          ) {
            event.target.scrollIntoView({
              block: 'nearest',
              inline: 'nearest',
              behavior: reduceMotion ? 'instant' : 'smooth',
            })
          }
        }}
      >
        <TabsTrigger value='resume' className='shrink-0 gap-1.5'>
          <FileText className='size-4' />
          简历预览
        </TabsTrigger>
        {model.touchedBoard && (
          <TabsTrigger value='board' className='shrink-0 gap-1.5'>
            <Table2 className='size-4' />
            求职看板
          </TabsTrigger>
        )}
        {model.touchedVersion && (
          <TabsTrigger value='version' className='shrink-0 gap-1.5'>
            <GitBranch className='size-4' />
            历史版本
          </TabsTrigger>
        )}
        {model.hasWrites && (
          <TabsTrigger value='changes' className='shrink-0 gap-1.5'>
            <ListChecks className='size-4' />
            变更记录
          </TabsTrigger>
        )}
      </TabsList>

      <Button
        type='button'
        variant='ghost'
        size='icon-xs'
        aria-label={canvasTabPinned ? '取消固定当前标签' : '固定当前标签'}
        aria-pressed={canvasTabPinned}
        onClick={() => setCanvasTabPinned(!canvasTabPinned)}
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-md transition-colors',
          canvasTabPinned
            ? 'bg-primary/15 text-primary'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        <AnimatedContent
          animationKey={canvasTabPinned ? 'pinned' : 'unpinned'}
          as='span'
          className='flex size-4 items-center justify-center'
        >
          {canvasTabPinned ? (
            <Pin className='size-4' />
          ) : (
            <PinOff className='size-4' />
          )}
        </AnimatedContent>
      </Button>
    </div>
  )
}
