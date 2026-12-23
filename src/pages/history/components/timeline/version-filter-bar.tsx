import type { VersionFilterCriteria, VersionSortOrder } from '../../filter'
import type { ResumeVersionSourceType } from '@/modules/resume/contracts/history'
import { ListFilter, Search, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { SOURCE_META } from '../../const'
import { isFilterActive } from '../../filter'
import { useHistoryMotion } from '../../hooks/use-history-motion'

const SOURCE_OPTIONS: Array<{
  value: ResumeVersionSourceType | 'all'
  label: string
}> = [
  { value: 'all', label: '全部来源' },
  { value: 'manual', label: SOURCE_META.manual.label },
  { value: 'ai_optimize', label: SOURCE_META.ai_optimize.label },
  { value: 'autosave', label: SOURCE_META.autosave.label },
  { value: 'restore', label: SOURCE_META.restore.label },
  { value: 'import', label: SOURCE_META.import.label },
]

const SORT_OPTIONS: Array<{ value: VersionSortOrder; label: string }> = [
  { value: 'newest', label: '最新在前' },
  { value: 'oldest', label: '最早在前' },
]

interface VersionFilterBarProps {
  criteria: VersionFilterCriteria
  onChange: (next: VersionFilterCriteria) => void
}

export default function VersionFilterBar({
  criteria,
  onChange,
}: VersionFilterBarProps) {
  const active = isFilterActive(criteria)
  const { reduceMotion, enter, exit, surfaceProps } = useHistoryMotion()

  return (
    <div className='flex items-center'>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            size='icon-sm'
            variant='ghost'
            aria-label='搜索版本'
            className={cn('relative', criteria.keyword && 'bg-muted')}
          >
            <Search />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align='end'
          side='top'
          {...surfaceProps}
          className={`${surfaceProps.className} history-popup-motion flex w-72 flex-row items-center gap-2 p-3`}
        >
          <Input
            value={criteria.keyword}
            aria-label='搜索版本名、说明或标签'
            placeholder='搜索版本名、说明或标签'
            onChange={(event) =>
              onChange({ ...criteria, keyword: event.target.value })
            }
          />
          {criteria.keyword && (
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label='清空搜索'
              onClick={() => onChange({ ...criteria, keyword: '' })}
            >
              <X />
            </Button>
          )}
        </PopoverContent>
      </Popover>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant='ghost'
            size='icon-sm'
            className={cn(
              'relative h-8 shrink-0',
              active && 'border-primary/40 text-primary',
            )}
            aria-label='筛选与排序'
          >
            <ListFilter className='size-3.5' />
            <AnimatePresence initial={false}>
              {active && (
                <motion.span
                  key='active-filter'
                  initial={{ opacity: 0, scale: reduceMotion ? 1 : 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, transition: exit }}
                  transition={enter}
                  className='absolute right-1 top-1 size-1.5 rounded-full bg-primary'
                />
              )}
            </AnimatePresence>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          {...surfaceProps}
          align='end'
          className={`${surfaceProps.className} history-popup-motion w-44`}
        >
          <DropdownMenuLabel>来源</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={criteria.source}
            onValueChange={(value) =>
              onChange({
                ...criteria,
                source: value as ResumeVersionSourceType | 'all',
              })
            }
          >
            {SOURCE_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>

          <DropdownMenuSeparator />
          <DropdownMenuCheckboxItem
            checked={criteria.milestoneOnly}
            onCheckedChange={(checked) =>
              onChange({ ...criteria, milestoneOnly: checked === true })
            }
          >
            仅看重点版本
          </DropdownMenuCheckboxItem>

          <DropdownMenuSeparator />
          <DropdownMenuLabel>排序</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={criteria.sort}
            onValueChange={(value) =>
              onChange({ ...criteria, sort: value as VersionSortOrder })
            }
          >
            {SORT_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
