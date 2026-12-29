import type { Ref } from 'react'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import useResumeListStore from '@/modules/resume/library/store'
import type { ResumeLibraryCounts } from '@/modules/resume/library/store/library/cache-model'
import { getFilterTotal } from '@/modules/resume/library/store/listing/queries'
import type { ResumeFilterMode } from '@/modules/resume/library/store/selection/resume-ui'

import { libraryFilters } from '@/app/first-open/library-layout'

export function LibraryFilters({
  disabled,
  resultsId,
  allTriggerRef,
  counts,
}: {
  disabled: boolean
  resultsId: string
  allTriggerRef: Ref<HTMLButtonElement>
  counts: ResumeLibraryCounts | null
}) {
  const filterMode = useResumeListStore((state) => state.filterMode)
  const setLibraryFilter = useResumeListStore((state) => state.setLibraryFilter)

  return (
    <Tabs
      value={filterMode}
      onValueChange={(value) => setLibraryFilter(value as ResumeFilterMode)}
      className='min-w-0'
    >
      <TabsList className='max-w-full' aria-label='简历分类'>
        {libraryFilters.map(([value, label]) => {
          const total = counts ? getFilterTotal(counts, value) : '—'

          const detail =
            value === 'roots' && counts
              ? `云端 ${counts.cloud} 份，本地 ${counts.local} 份`
              : undefined

          return (
            <TabsTrigger
              key={value}
              disabled={disabled}
              ref={value === 'all' ? allTriggerRef : undefined}
              value={value}
              id={`${resultsId}-${value}`}
              aria-controls={resultsId}
              title={detail}
              aria-label={label}
              aria-description={
                counts
                  ? `${total} 份${detail ? '，' + detail : ''}`
                  : '数量暂不可用'
              }
              className='flex-none gap-1.5 px-2 text-[13px] sm:px-3 sm:text-sm'
            >
              {label}
              <span className='text-xs font-normal text-muted-foreground tabular-nums'>
                {total}
              </span>
            </TabsTrigger>
          )
        })}
      </TabsList>
    </Tabs>
  )
}
