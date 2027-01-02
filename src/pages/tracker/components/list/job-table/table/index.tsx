import { useTrackerPages } from '@/pages/tracker/hooks/use-tracker-jobs'
import { useCompanyGroups } from '@/modules/tracker/flows/use-company-reads'
import { MoreJobs } from '../../../more-jobs'
import { useJobWindow } from '@/pages/tracker/hooks/use-job-window'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import { PresenceTableRow } from '@/components/motion/presence-item'
import { useJobActions } from '../../use-job-actions'
import { JobConfirmation } from '../../../job-confirmation'
import { Checkbox } from '@/components/ui/checkbox'
import { DURATION, EASE } from '@/lib/motion'
import useTrackerStore from '@/pages/tracker/store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { CompanyGroupTitle } from '../company-group-title'
import { SortableHead } from '../sortable-head'
import { JobTableRow } from '../job-table-row'

interface JobTableProps {
  jobs: JobApplication[]
  groupByCompany?: boolean
}

export function JobTable({ jobs, groupByCompany = false }: JobTableProps) {
  const { complete: scopeComplete, selectAll, loading } = useTrackerPages()
  const reduceMotion = useReducedMotion()

  const { isSelectMode, selectedIds, saveJobFields, sortBy, sortDir, setSort } =
    useTrackerStore(
      useShallow((state) => ({
        isSelectMode: state.isSelectMode,
        selectedIds: state.selectedIds,
        saveJobFields: state.saveJobFields,
        sortBy: state.sortBy,
        sortDir: state.sortDir,
        setSort: state.setSort,
      })),
    )

  const { changeStatus, requestDelete, confirmation } = useJobActions()

  const { rows, ...page } = useJobWindow(jobs)
  const groups = useCompanyGroups(rows, groupByCompany)

  const allSelected =
    scopeComplete &&
    jobs.length > 0 &&
    jobs.every((job) => selectedIds.has(job.id))

  const layoutKey = useMemo(
    () => ({ jobs: rows, isSelectMode }),
    [rows, isSelectMode],
  )

  const handleArchive = useCallback(
    async (job: JobApplication) => {
      const next = !job.archived

      try {
        await saveJobFields(job.id, { archived: next })
      } catch (error) {
        toast.error('操作失败', { description: getTrackerErrorMessage(error) })
      }
    },
    [saveJobFields],
  )

  return (
    <div className='@container/jobs flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'>
      <div className='scrollbar-thin-subtle min-h-0 flex-1 overflow-auto'>
        <table className='w-full min-w-[420px] table-fixed text-sm'>
          <thead className='sticky top-0 z-10 bg-background text-xs text-muted-foreground [&_th]:bg-muted/65 [&_th:first-child]:rounded-l-lg [&_th:last-child]:rounded-r-lg'>
            <tr>
              {isSelectMode && (
                <th className='w-12 px-4 py-3.5 text-left'>
                  <Checkbox
                    checked={allSelected}
                    aria-label='选择全部'
                    disabled={loading}
                    onCheckedChange={() =>
                      selectAll().catch((error) => {
                        toast.error(getTrackerErrorMessage(error))
                      })
                    }
                  />
                </th>
              )}
              <SortableHead
                field='company'
                label='职位与公司'
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={setSort}
              />
              <th className='hidden w-[14%] px-3 py-3 text-left font-medium @min-[880px]/jobs:table-cell'>
                地点与薪资
              </th>
              <SortableHead
                field='status'
                label='当前阶段'
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={setSort}
              />
              <th className='hidden w-[24%] px-3 py-3 text-left font-medium @min-[680px]/jobs:table-cell @min-[880px]/jobs:w-[20%]'>
                跟进安排
              </th>
              <SortableHead
                field='updated'
                label='最近更新'
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={setSort}
              />
              <th className='w-16 px-3 py-3 text-right font-medium @min-[745px]/jobs:w-44'>
                操作
              </th>
            </tr>
          </thead>
          <tbody className='relative'>
            <AnimatePresence initial={false} mode='popLayout'>
              {rows.flatMap((job, index) => [
                ...(groupByCompany &&
                jobs[index - 1]?.tracker_company_id !== job.tracker_company_id
                  ? [
                      <PresenceTableRow
                        key={`company-${job.tracker_company_id}`}
                        layout={reduceMotion ? false : 'position'}
                        layoutDependency={layoutKey}
                        initial={reduceMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{
                          opacity: 0,
                          transition: {
                            duration: reduceMotion ? 0 : DURATION.fast,
                            ease: EASE.out,
                          },
                        }}
                        transition={{
                          duration: reduceMotion ? 0 : DURATION.base,
                          ease: EASE.out,
                          layout: reduceMotion
                            ? { duration: 0 }
                            : {
                                type: 'tween',
                                duration: DURATION.base,
                                ease: EASE.out,
                              },
                        }}
                        className='border-t bg-muted/40'
                      >
                        <td
                          colSpan={isSelectMode ? 7 : 6}
                          className='px-4 py-3'
                        >
                          <CompanyGroupTitle
                            job={job}
                            facts={groups.data?.get(job.tracker_company_id)}
                            failed={groups.isError}
                            onRetry={() => groups.refetch()}
                          />
                        </td>
                      </PresenceTableRow>,
                    ]
                  : []),
                <JobTableRow
                  key={job.id}
                  job={job}
                  index={index}
                  layoutKey={layoutKey}
                  onStatusChange={changeStatus}
                  onArchive={handleArchive}
                  onDelete={requestDelete}
                />,
              ])}
            </AnimatePresence>
          </tbody>
        </table>
        <MoreJobs {...page} />
      </div>
      {confirmation && <JobConfirmation {...confirmation} />}
    </div>
  )
}
