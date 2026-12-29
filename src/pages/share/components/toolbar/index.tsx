import type { ShareManagementStatus as ShareStatusFilter } from '@/modules/share/contracts/management'
import { ChevronDown, FileUser, ListFilter, Search, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useEffect, useState } from 'react'
import { PresenceDiv } from '@/components/motion/presence-item'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import ResumeCommand from '../resume-option-command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { DURATION, EASE } from '@/lib/motion'
import {
  SHARE_SEARCH_INPUT_ID,
  SHARE_STATUS_FILTERS,
} from '@/modules/share/flows/const'
import { useShareFilterActions } from '../../hooks/use-share-filter-actions'
import useShareStore from '@/modules/share/flows/store'
import { useDebouncedValue } from '@/hooks/timing/use-debounce'

export default function Toolbar({ fullWidth }: { fullWidth: boolean }) {
  const statusCounts = useShareStore((state) => state.statusCounts)
  const statsError = useShareStore((state) => state.statsError)
  const statsLoading = useShareStore((state) => state.statsLoading)
  const resumeFilterNames = useShareStore((state) => state.resumeFilterNames)
  const searchKeyword = useShareStore((state) => state.searchKeyword)
  const resumeFilters = useShareStore((state) => state.resumeFilters)
  const statusFilter = useShareStore((state) => state.statusFilter)

  const {
    reloadManagementStats,
    setPageKeyword,
    setSearchKeyword,
    setResumeFilters,
    setStatusFilter,
  } = useShareStore.getState()

  const { resetFilters, clearSearch } = useShareFilterActions()
  const [resumeOpen, setResumeOpen] = useState(false)
  const reduceMotion = useReducedMotion()

  const filterLabel =
    statusFilter === 'all'
      ? '全部状态'
      : SHARE_STATUS_FILTERS.find((item) => item.value === statusFilter)?.label

  const selectedLabel =
    resumeFilters.length === 0
      ? '全部简历'
      : resumeFilters.length === 1
        ? (resumeFilterNames[resumeFilters[0]] ?? '已选 1 项')
        : `已选 ${resumeFilters.length} 份简历`

  const [composing, setComposing] = useState(false)
  const settledKeyword = useDebouncedValue(searchKeyword, 200)

  useEffect(() => {
    if (!composing && settledKeyword === searchKeyword)
      setPageKeyword(settledKeyword)
  }, [composing, settledKeyword, searchKeyword, setPageKeyword])

  const hasFilter = resumeFilters.length > 0 || statusFilter !== 'all'

  return (
    <div
      className={
        '@container/filters min-w-0 shrink-0 space-y-2' +
        (fullWidth
          ? ' @min-[860px]/workspace:w-[calc(54%-1.75rem)] @min-[1060px]/workspace:w-[calc(54%-3rem)]'
          : '')
      }
    >
      {statsError && (
        <div
          role='alert'
          className='flex items-center gap-2 text-sm text-muted-foreground'
        >
          分享统计暂时不可用
          <Button
            variant='outline'
            size='sm'
            disabled={statsLoading}
            onClick={() => reloadManagementStats()}
          >
            重试统计
          </Button>
        </div>
      )}
      <div className='flex flex-wrap items-center gap-2'>
        <div className='relative min-w-0 basis-full @min-[440px]/filters:flex-1'>
          <Search className='pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' />
          <Input
            id={SHARE_SEARCH_INPUT_ID}
            aria-label='搜索分享链接'
            value={searchKeyword}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
            onChange={(event) => setSearchKeyword(event.target.value)}
            placeholder='搜索分享链接'
            className='h-9 rounded-lg pl-9 pr-8 text-sm shadow-none'
          />
          <AnimatePresence initial={false}>
            {searchKeyword && (
              <PresenceDiv
                className='absolute right-0.5 top-0.5'
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{
                  duration: reduceMotion ? 0 : DURATION.fast,
                  ease: EASE.out,
                }}
              >
                <Button
                  variant='ghost'
                  size='icon-sm'
                  aria-label='清空搜索'
                  onClick={clearSearch}
                >
                  <X className='size-3.5' />
                </Button>
              </PresenceDiv>
            )}
          </AnimatePresence>
        </div>
        <Select
          value={statusFilter}
          onValueChange={(value) => setStatusFilter(value as ShareStatusFilter)}
        >
          <SelectTrigger
            aria-label={'按分享状态筛选，' + filterLabel}
            className='min-w-0 flex-1 gap-1 rounded-lg px-2 text-[13px] shadow-none @min-[440px]/filters:flex-none'
          >
            <ListFilter className='size-4 text-muted-foreground @max-[284px]/filters:hidden' />
            <span className='flex-1 truncate text-left'>{filterLabel}</span>
          </SelectTrigger>
          <SelectContent position='popper' align='start' className='w-44'>
            {SHARE_STATUS_FILTERS.map(({ value, label }) => (
              <SelectItem
                key={value}
                value={value}
                className='[&>span:last-child]:flex-1'
              >
                {value === 'all' ? '全部状态' : label}
                <span className='ml-auto text-xs text-muted-foreground tabular-nums'>
                  {statsError ? '—' : (statusCounts?.[value] ?? '—')}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Popover open={resumeOpen} onOpenChange={setResumeOpen}>
          <PopoverTrigger asChild>
            <Button
              variant='outline'
              aria-label={`筛选简历：${selectedLabel}`}
              className='h-9 min-w-0 flex-1 justify-start gap-1 rounded-lg px-2 text-[13px] font-normal shadow-none @min-[440px]/filters:w-28 @min-[440px]/filters:flex-none'
            >
              <FileUser className='size-4 text-muted-foreground @max-[284px]/filters:hidden' />
              <span className='min-w-0 flex-1 truncate text-left'>
                {selectedLabel}
              </span>
              <ChevronDown className='size-3.5 text-muted-foreground' />
            </Button>
          </PopoverTrigger>
          <PopoverContent className='w-64 p-0' align='end'>
            <ResumeCommand
              open={resumeOpen}
              selected={resumeFilters}
              onSelect={(resume) => {
                const next = resumeFilters.includes(resume.resume_id)
                  ? resumeFilters.filter((id) => id !== resume.resume_id)
                  : [...resumeFilters, resume.resume_id]

                setResumeFilters(next, resume)
              }}
            />
            {resumeFilters.length > 0 && (
              <div className='border-t p-1'>
                <Button
                  variant='ghost'
                  size='sm'
                  className='w-full justify-start'
                  onClick={() => setResumeFilters([])}
                >
                  <X className='size-3.5' />
                  清空选择
                </Button>
              </div>
            )}
          </PopoverContent>
        </Popover>
        <AnimatePresence initial={false}>
          {hasFilter && (
            <PresenceDiv
              className='shrink-0'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{
                duration: reduceMotion ? 0 : DURATION.fast,
                ease: EASE.out,
              }}
            >
              <Button
                variant='ghost'
                size='icon'
                title='重置筛选'
                className='text-muted-foreground'
                aria-label='重置筛选'
                onClick={resetFilters}
              >
                <X className='size-3.5' aria-hidden />
              </Button>
            </PresenceDiv>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
