import { MobileSortDrawer } from '../sidebar/mobile-sort-drawer'
import { ListTree } from 'lucide-react'
import { ModeIcon } from './mode-icon'
import { Button } from '@/components/ui/button'
import useResumeStore from '@/store/resume/form'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { useResumeCheckStore } from '../../store/checks'
import {
  CHECK_LEVELS,
  highestCheckSeverity,
} from '../../utils/check-presentation'

export function CheckModeToggle() {
  const order = useResumeStore((state) => state.order)
  const visibilityState = useResumeStore((state) => state.visibility)
  const onUpdateOrder = useResumeStore((state) => state.updateOrder)
  const onToggleVisibility = useResumeStore((state) => state.toggleVisibility)
  const tab = useResumeCheckStore((state) => state.tab)
  const issues = useResumeCheckStore((state) => state.issues)
  const count = issues.filter((issue) => !issue.resolved).length
  const severity = highestCheckSeverity(issues)

  return (
    <>
      <TabsList
        aria-label='编辑模式'
        className='gap-0.5 rounded-xl bg-muted/90 p-1 group-data-[orientation=horizontal]/tabs:h-10 [&_button]:gap-1.5 [&_button]:rounded-lg [&_button]:px-2 @min-[442px]/modes:[&_button]:px-3 [&_svg]:hidden max-md:@min-[332px]/modes:[&_svg]:block md:@min-[364px]/modes:[&_svg]:block [&_button]:font-semibold [&_button]:cursor-pointer [&_button]:transition-none [&_[data-state=active]]:bg-background [&_[data-state=active]]:shadow-sm'
      >
        <TabsTrigger asChild value='edit' data-check-mode='edit'>
          <button type='button'>
            <ModeIcon name='edit' active={tab === 'edit'} /> 编辑
          </button>
        </TabsTrigger>
        <TabsTrigger asChild value='layout' data-check-mode='layout'>
          <button type='button'>
            <ModeIcon name='layout' active={tab === 'layout'} /> 排版
          </button>
        </TabsTrigger>
        <TabsTrigger
          asChild
          value='checks'
          data-check-mode='checks'
          data-severity={severity}
          aria-label={'检查' + (count ? ' ' + count : '')}
        >
          <button type='button'>
            <ModeIcon name='checks' active={tab === 'checks'} /> 检查
            {count > 0 && (
              <span
                className={cn(
                  'inline-flex min-w-4 h-4 items-center justify-center rounded-full bg-foreground/10 px-1 text-[11px] font-semibold tabular-nums',
                  severity && CHECK_LEVELS[severity].badge,
                )}
              >
                {count}
              </span>
            )}
          </button>
        </TabsTrigger>
      </TabsList>
      {tab === 'edit' && (
        <MobileSortDrawer
          order={order}
          visibilityState={visibilityState}
          onConfirm={onUpdateOrder}
          onToggleVisibility={onToggleVisibility}
          trigger={
            <Button
              variant='ghost'
              data-feature-guide-sort
              aria-label='管理栏目'
              title='管理栏目'
              className='ml-auto shrink-0 gap-1.5 px-2 font-medium text-foreground/80 hover:text-foreground'
            >
              <ListTree />
              <span className='hidden @min-[390px]/modes:inline'>管理栏目</span>
              <span className='@min-[390px]/modes:hidden @max-[254px]/modes:hidden'>
                栏目
              </span>
            </Button>
          }
        />
      )}
    </>
  )
}
