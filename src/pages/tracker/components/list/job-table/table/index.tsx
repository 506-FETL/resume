import type { JobDeletionTarget } from '@/modules/tracker/contracts/commands'
import { captureJobDeletion } from '@/store/tracker/account-scope'
import { MoreJobs } from '../../../more-jobs'
import { useJobWindow } from '../../../../hooks/use-job-window'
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
import { DURATION, EASE } from '@/lib/motion'
import { APPLICATION_STATUS_CONFIG } from '../../../../const'
import { isTrackerAccountScopeError } from '@/store/tracker/account-scope'
import useTrackerStore, { getTrackerConflictAction } from '../../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { CompanyGroupTitle } from '../company-group-title'
import { JobTableRow } from '../job-table-row'

interface JobTableProps {
  jobs: JobApplication[]
  groupByCompany?: boolean
}

export function JobTable({ jobs, groupByCompany = false }: JobTableProps) {
  const reduceMotion = useReducedMotion()

  const { isSelectMode, changeJobStatus, saveJobFields, deleteJob } =
    useTrackerStore(
      useShallow((state) => ({
        isSelectMode: state.isSelectMode,
        changeJobStatus: state.changeJobStatus,
        saveJobFields: state.saveJobFields,
        deleteJob: state.deleteJob,
      })),
    )

  const [pendingDeleteJob, setPendingDeleteJob] =
    useState<JobDeletionTarget | null>(null)

  const [pendingStatus, setPendingStatus] = useState<{
    job: JobApplication
    status: JobApplication['status']
  } | null>(null)

  const { rows, ...page } = useJobWindow(jobs)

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
      if (newStatus === 'offer' || newStatus === 'rejected') {
        setPendingStatus({ job, status: newStatus })

        return
      }

      await commitStatus(job, newStatus)
    },
    [commitStatus],
  )

  const handleDelete = async (job: JobDeletionTarget) => {
    try {
      await deleteJob(job)
      toast.success('已删除')
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      console.error('Failed to delete job:', error)
      toast.error('删除失败', { description: getTrackerErrorMessage(error) })
    }
  }

  const handleArchive = useCallback(
    async (job: JobApplication) => {
      const next = !job.archived

      try {
        await saveJobFields(job.id, { archived: next }, job)
      } catch (error) {
        if (isTrackerAccountScopeError(error)) return

        toast.error('操作失败', { description: getTrackerErrorMessage(error) })
      }
    },
    [saveJobFields],
  )

  return (
    <div className='relative min-w-0 px-3 pt-3 pb-5'>
      <table aria-label='职位列表' className='w-full table-fixed text-sm'>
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
                      className='bg-muted/40'
                    >
                      <td className='px-4 py-3'>
                        <CompanyGroupTitle job={job} />
                      </td>
                    </PresenceTableRow>,
                  ]
                : []),
              <JobTableRow
                key={job.id}
                job={job}
                layoutKey={layoutKey}
                onStatusChange={handleStatusChange}
                onArchive={handleArchive}
                onDelete={(target) =>
                  setPendingDeleteJob(captureJobDeletion(target))
                }
              />,
            ])}
          </AnimatePresence>
        </tbody>
      </table>
      <MoreJobs {...page} />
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
