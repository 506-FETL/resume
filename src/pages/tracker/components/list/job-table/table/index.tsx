import { useCompanyGroups } from '@/modules/tracker/flows/use-company-reads'
import { isTerminalStatus } from '@/modules/tracker/domain/process/status'
import { MoreJobs } from '../../../more-jobs'
import { useJobWindow } from '@/pages/tracker/hooks/use-job-window'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import { PresenceTableRow } from '@/components/motion/presence-item'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { DURATION, EASE } from '@/lib/motion'
import { APPLICATION_STATUS_CONFIG } from '@/pages/tracker/const'
import {
  captureJobDeletion,
  isTrackerAccountScopeError,
} from '@/modules/tracker/store/account-scope'
import useTrackerStore, {
  getTrackerConflictAction,
} from '@/pages/tracker/store'
import type { JobDeletionTarget } from '@/modules/tracker/contracts/commands'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { CompanyGroupTitle } from '../company-group-title'
import { SortableHead } from '../sortable-head'
import { JobTableRow } from '../job-table-row'

interface JobTableProps {
  jobs: JobApplication[]
  groupByCompany?: boolean
}

export function JobTable({ jobs, groupByCompany = false }: JobTableProps) {
  const reduceMotion = useReducedMotion()

  const {
    isSelectMode,
    selectedIds,
    scopeComplete,
    loading,
    selectAll,
    changeJobStatus,
    saveJobFields,
    deleteJobs,
    sortBy,
    sortDir,
    setSort,
  } = useTrackerStore(
    useShallow((state) => ({
      isSelectMode: state.isSelectMode,
      selectedIds: state.selectedIds,
      scopeComplete: state.scopeComplete,
      loading: state.loading,
      selectAll: state.selectAll,
      changeJobStatus: state.changeJobStatus,
      saveJobFields: state.saveJobFields,
      deleteJobs: state.deleteJobs,
      sortBy: state.sortBy,
      sortDir: state.sortDir,
      setSort: state.setSort,
    })),
  )

  const [pendingDeleteJob, setPendingDeleteJob] =
    useState<JobDeletionTarget | null>(null)

  const [pendingStatus, setPendingStatus] = useState<{
    job: JobApplication
    status: JobApplication['status']
  } | null>(null)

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

  const commitStatus = useCallback(
    async (job: JobApplication, newStatus: JobApplication['status']) => {
      try {
        await changeJobStatus(job.id, newStatus, {}, job.workflow_revision)
      } catch (error) {
        if (isTrackerAccountScopeError(error)) return

        toast.error('更新状态失败', {
          description: getTrackerErrorMessage(error),
          action: getTrackerConflictAction(error),
        })
      }
    },
    [changeJobStatus],
  )

  const handleStatusChange = useCallback(
    async (job: JobApplication, newStatus: JobApplication['status']) => {
      if (job.status === newStatus) return
      if (isTerminalStatus(newStatus)) {
        setPendingStatus({ job, status: newStatus })

        return
      }

      await commitStatus(job, newStatus)
    },
    [commitStatus],
  )

  const handleDelete = async (job: JobDeletionTarget) => {
    try {
      await deleteJobs([job])
      toast.success('已删除')
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      console.error('Failed to delete job:', error)

      toast.error(
        getTrackerErrorMessage(error, '无法确认删除结果，请刷新后核对。'),
      )
    }
  }

  const handleArchive = useCallback(
    async (job: JobApplication) => {
      const next = !job.archived

      try {
        await saveJobFields(job.id, { archived: next })
      } catch (error) {
        if (isTrackerAccountScopeError(error)) return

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
                        if (!isTrackerAccountScopeError(error))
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
                  onStatusChange={handleStatusChange}
                  onArchive={handleArchive}
                  onDelete={(job) =>
                    setPendingDeleteJob(captureJobDeletion(job))
                  }
                />,
              ])}
            </AnimatePresence>
          </tbody>
        </table>
        <MoreJobs {...page} />
      </div>
      <AlertDialog
        open={pendingStatus !== null}
        onOpenChange={(open) => !open && setPendingStatus(null)}
      >
        <AlertDialogContent size='sm'>
          <AlertDialogHeader>
            <AlertDialogTitle>确认变更流程？</AlertDialogTitle>
            <AlertDialogDescription>
              将把该职位标记为「
              {pendingStatus
                ? APPLICATION_STATUS_CONFIG[pendingStatus.status].label
                : ''}
              」。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!pendingStatus) return

                commitStatus(pendingStatus.job, pendingStatus.status)
                setPendingStatus(null)
              }}
            >
              确认
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={pendingDeleteJob !== null}
        onOpenChange={(open) => !open && setPendingDeleteJob(null)}
      >
        <AlertDialogContent size='sm'>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除职位？</AlertDialogTitle>
            <AlertDialogDescription>
              {`「${pendingDeleteJob?.company ?? ''} - ${pendingDeleteJob?.position ?? ''}」及其投递记录、原件和历次更正文件将永久删除，无法恢复。`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingDeleteJob(null)}>
              取消
            </AlertDialogCancel>
            <AlertDialogAction
              className='bg-destructive text-destructive-foreground hover:bg-destructive/90'
              onClick={() => {
                if (!pendingDeleteJob) return

                const job = pendingDeleteJob

                setPendingDeleteJob(null)
                handleDelete(job)
              }}
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
