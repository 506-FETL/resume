import type { PropsWithChildren } from 'react'
import type { AdvancedToolKey } from '@/features/optimization-tools/types'
import { RefreshCw, X } from 'lucide-react'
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
} from '@/features/optimization-tools/config'
import { useIsMobile } from '@/hooks/use-mobile'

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
          : 'h-[min(84dvh,50rem)] gap-0 rounded-2xl sm:max-w-[min(68rem,calc(100vw-3rem))]'
      }
    >
      <header className='flex min-w-0 shrink-0 items-center gap-2 px-4 pt-2 pb-1 md:h-16 md:px-6 md:py-0 md:pr-16'>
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
        <div className='shrink-0 border-b px-2 md:px-5'>
          <TabsList
            variant='line'
            aria-label='简历工具'
            className='grid w-full grid-cols-4 gap-0 px-0 group-data-[orientation=horizontal]/tabs:h-11 md:flex md:w-fit md:gap-5'
          >
            {TOOL_DEFINITIONS.map((tool) => (
              <TabsTrigger
                key={tool.key}
                value={tool.key}
                className='px-0 text-xs min-[370px]:text-[13px] md:flex-none md:px-2 md:text-sm'
              >
                <tool.icon
                  aria-hidden
                  className='hidden md:block'
                  strokeWidth={1.7}
                />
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
