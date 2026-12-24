import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import { useMemo, useState } from 'react'
import { Building2, MapPin, SlidersHorizontal, X } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { filterTrackerJobs } from '@/modules/tracker/domain/process/filtering'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { BOARD_COLUMNS, COMMON_CITIES } from '../../const'
import { useTrackerOverview } from '../../hooks/use-tracker-overview'
import useTrackerStore from '../../store'
import { CompanyPicker } from '../drawer/company-picker'
import { TrackerSearch } from './search'

const pickerStyle =
  'h-9 border-transparent shadow-none dark:bg-transparent [&_input]:text-right [&_input]:text-sm'

function FilterPanel({ close }: { close: () => void }) {
  const store = useTrackerStore.getState()
  const [company, setCompany] = useState(store.filterCompanyId)
  const [location, setLocation] = useState(store.filterLocation)

  const [stages, setStages] = useState<ApplicationStatus[]>(() =>
    store.filterStatus ? [store.filterStatus] : store.filterStages,
  )

  const { jobs, baseComplete, keyword, archived, metric, focused } =
    useTrackerStore(
      useShallow((state) => ({
        jobs: state.jobs,
        baseComplete: state.baseScopeComplete,
        keyword: state.searchKeyword,
        archived: state.showArchived,
        metric: state.metricFilter,
        focused: state.focusedOnly,
      })),
    )

  const { stats, stageCounts, pendingByStage, busy, error } =
    useTrackerOverview()

  const locations = useMemo(() => {
    const options = new Set(
      jobs.map((row) => row.location.trim()).filter(Boolean),
    )

    if (!baseComplete) {
      for (const city of ['远程', ...COMMON_CITIES]) options.add(city)
    }
    if (location.trim()) options.add(location.trim())

    return [...options]
  }, [jobs, baseComplete, location])

  const period = useTrackerStore((state) => state.queryPeriod)

  const count = useMemo(() => {
    if (baseComplete && period)
      return filterTrackerJobs(period, jobs, {
        filterStatus: null,
        filterStages: stages,
        filterCompanyId: company,
        filterLocation: location.trim(),
        metricFilter: metric,
        searchKeyword: keyword,
        showArchived: archived,
        focusedOnly: focused,
      }).length

    if (
      busy ||
      error ||
      company !== store.filterCompanyId ||
      location ||
      store.filterLocation ||
      store.filterStages.length
    )
      return null

    if (!stages.length) return metric ? stats[metric] : stats.total

    const counts = metric === 'pending' ? pendingByStage : stageCounts

    return stages.reduce((sum, stage) => sum + (counts[stage] ?? 0), 0)
  }, [
    period,
    baseComplete,
    jobs,
    stages,
    company,
    location,
    metric,
    keyword,
    archived,
    focused,
    busy,
    error,
    store.filterCompanyId,
    store.filterLocation,
    store.filterStages,
    stats,
    pendingByStage,
    stageCounts,
  ])

  function apply() {
    useTrackerStore.getState().applyJobFilters(stages, company, location)
    close()
  }

  return (
    <>
      <div className='flex items-center justify-between'>
        <PopoverTitle
          id='tracker-filter-heading'
          className='text-base font-semibold'
        >
          筛选职位
        </PopoverTitle>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label='关闭筛选'
          className='-mr-1 text-muted-foreground'
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <fieldset>
        <legend className='mb-2 text-[13px] text-muted-foreground'>
          申请阶段
        </legend>
        <div className='grid grid-cols-2 gap-x-3 gap-y-1'>
          {BOARD_COLUMNS.map(({ status, label }) => {
            const checked = stages.includes(status)

            return (
              <label
                key={status}
                className={cn(
                  'flex min-h-[34px] cursor-pointer items-center gap-2 rounded-lg px-1.5 text-sm hover:bg-muted [@media(pointer:coarse)]:min-h-11',
                  checked &&
                    'bg-indigo-500/10 font-semibold text-indigo-600 hover:bg-indigo-500/15 dark:text-indigo-300',
                )}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(next) =>
                    setStages((current) =>
                      next
                        ? [...current, status]
                        : current.filter((stage) => stage !== status),
                    )
                  }
                  className='cursor-pointer border-slate-400 shadow-none data-[state=checked]:border-indigo-600 data-[state=checked]:bg-indigo-600 data-[state=checked]:text-white'
                />
                {label}
              </label>
            )
          })}
        </div>
      </fieldset>
      <div className='grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 border-y py-2.5'>
        <label
          htmlFor='tracker-company-filter'
          className='flex items-center gap-2 pl-1'
        >
          <Building2 className='size-4 text-muted-foreground' />
          公司
        </label>
        <CompanyPicker
          compact
          id='tracker-company-filter'
          value={company}
          onChange={setCompany}
          allLabel='全部公司'
          feedbackPlacement='inline'
          inputClassName={pickerStyle}
        />
        <label
          htmlFor='tracker-location-filter'
          className='flex items-center gap-2 pl-1'
        >
          <MapPin className='size-4 text-muted-foreground' />
          地点
        </label>
        <Combobox
          items={locations}
          value={location || null}
          inputValue={location}
          onInputValueChange={setLocation}
          onValueChange={(next) => setLocation(next ?? '')}
        >
          <ComboboxInput
            id='tracker-location-filter'
            className={pickerStyle}
            placeholder='全部地点'
            showClear
          />
          <ComboboxContent>
            <ComboboxList>
              {(item: string) => (
                <ComboboxItem key={item} value={item}>
                  {item}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>
      <div className='flex items-center justify-between'>
        <Button
          variant='ghost'
          className='px-1 text-muted-foreground'
          onClick={() => {
            setCompany(null)
            setLocation('')
            setStages([])
          }}
        >
          重置
        </Button>
        <Button onClick={apply} className='rounded-lg px-3.5'>
          {count === null ? '查看职位' : `查看 ${count} 个职位`}
        </Button>
      </div>
    </>
  )
}

export default function FilterMenu() {
  const [open, setOpen] = useState(false)
  const reduce = useReducedMotion()

  const active = useTrackerStore(
    (state) =>
      Number(Boolean(state.filterStatus || state.filterStages.length)) +
      Number(Boolean(state.filterLocation)) +
      Number(Boolean(state.filterCompanyId)),
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div className='flex h-10 min-w-0 flex-1 items-center rounded-[10px] border border-[#dcdeed] bg-background pr-1 focus-within:border-ring dark:border-input'>
          <TrackerSearch />
          <span className='mr-1 h-4 w-px shrink-0 bg-border' aria-hidden />
          <PopoverTrigger asChild>
            <Button
              variant='ghost'
              size='sm'
              aria-label={
                active ? '筛选职位，已应用 ' + active + ' 个条件' : '筛选职位'
              }
              className={cn(
                'gap-1.5 rounded-[7px] px-2 text-foreground/75 aria-expanded:bg-indigo-500/10 aria-expanded:text-indigo-600 dark:aria-expanded:text-indigo-300',
                active &&
                  'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300',
              )}
            >
              <SlidersHorizontal className='size-[15px]' />
              <span className='@max-[230px]/board-search:hidden'>筛选</span>
              {active > 0 && active}
            </Button>
          </PopoverTrigger>
        </div>
      </PopoverAnchor>
      <PopoverContent
        align='start'
        sideOffset={7}
        collisionPadding={10}
        aria-labelledby='tracker-filter-heading'
        className='max-h-(--radix-popover-content-available-height) w-[min(324px,calc(100vw-20px))] gap-3 overflow-y-auto overscroll-contain rounded-[14px] px-5 py-3.5 shadow-xl'
        style={{
          animationDuration: (reduce ? 0 : DURATION.fast) + 's',
          animationTimingFunction: 'cubic-bezier(' + EASE.out.join(',') + ')',
        }}
        onInteractOutside={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('[data-slot=combobox-content]')
          )
            event.preventDefault()
        }}
        onEscapeKeyDown={(event) => {
          if (document.querySelector('[data-slot=combobox-content][data-open]'))
            event.preventDefault()
        }}
      >
        <FilterPanel close={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}
