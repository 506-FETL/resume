import type { PropsWithChildren } from 'react'
import type { AdvancedToolKey } from '@/modules/optimization/ui/tools/types'
import { RefreshCw, X } from 'lucide-react'
import { ToolGlyph } from './tool-glyph'
import ToolMeta from './tool-meta'
import { Button } from '@/components/ui/button'
import {
  ResponsiveDialog,
  ResponsiveDialogTitle,
  ResponsiveDialogDescription,
} from '@/components/ui/responsive-dialog'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  TOOL_DEFINITIONS,
  getToolDefinition,
} from '@/modules/optimization/ui/tools/config'
import { useIsMobile } from '@/hooks/viewport/use-mobile'

interface ModalProps extends PropsWithChildren {
  activeTool: AdvancedToolKey
  onSelect: (key: AdvancedToolKey) => void
  onOpenChange: (open: boolean) => void
  open: boolean
  opener: HTMLElement | null
  offline: boolean
  name?: string
  refreshing: boolean
  onRefresh: () => void
}

export function AdvancedToolsModal({
  children,
  activeTool,
  onSelect,
  onOpenChange,
  open,
  opener,
  offline,
  name,
  refreshing,
  onRefresh,
}: ModalProps) {
  const mobile = useIsMobile()
  const selected = getToolDefinition(activeTool)

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={onOpenChange}
      returnFocusTo={opener}
      contentClassName={
        mobile
          ? 'data-[swipe-axis=y]:[--drawer-content-height:94dvh] data-[swipe-axis=y]:[--drawer-content-max-height:94dvh]'
          : 'h-[min(86dvh,37rem)] max-h-[calc(100dvh-2rem)] gap-0 rounded-2xl sm:max-w-[min(61rem,calc(100vw-3rem))]'
      }
    >
      <header className='flex min-w-0 shrink-0 items-center gap-2 px-4 pt-2 pb-1 md:h-15 md:px-6 md:py-0 md:pr-16'>
        <ResponsiveDialogTitle className='shrink-0 text-base font-semibold'>
          简历工具<span className='sr-only'> · {selected?.title}</span>
        </ResponsiveDialogTitle>
        <ResponsiveDialogDescription className='sr-only'>
          {selected?.description}
        </ResponsiveDialogDescription>
        <ToolMeta name={name} offline={offline} />
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='刷新简历'
          title='刷新简历'
          disabled={refreshing}
          aria-busy={refreshing}
          onClick={onRefresh}
        >
          <RefreshCw />
        </Button>
        {mobile && (
          <Button
            size='icon-sm'
            variant='ghost'
            aria-label='关闭'
            onClick={() => onOpenChange(false)}
          >
            <X />
          </Button>
        )}
      </header>
      <Tabs
        className='min-h-0 flex-1 gap-0'
        value={activeTool}
        onValueChange={(value) => {
          const next = TOOL_DEFINITIONS.find((tool) => tool.key === value)

          if (next) onSelect(next.key)
        }}
      >
        <div className='shrink-0 px-3 pb-1 md:px-6'>
          <TabsList
            aria-label='简历工具'
            variant='line'
            className='grid w-full grid-cols-3 gap-1 p-0 group-data-[orientation=horizontal]/tabs:h-11 md:flex md:w-fit md:gap-6'
          >
            {TOOL_DEFINITIONS.map((tool) => (
              <TabsTrigger
                key={tool.key}
                value={tool.key}
                className='group/tab h-11 flex-none gap-2 rounded-none px-0 text-[13px] text-muted-foreground data-[state=active]:font-semibold min-[360px]:text-sm md:px-1'
              >
                <ToolGlyph tool={tool.key} active={tool.key === activeTool} />
                {mobile ? tool.shortTitle : tool.title}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {children}
      </Tabs>
    </ResponsiveDialog>
  )
}
