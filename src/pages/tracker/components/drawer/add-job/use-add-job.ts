import { isTerminalStatus } from '@/modules/tracker/domain/process/status'
import { startJobWorkflow } from '@/modules/tracker/domain/process/workflow'
import type { ComponentProps } from 'react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import type { Drawer } from '@/components/ui/drawer'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { createCompany } from '@/composition/tracker/creation'
import {
  assertTrackerAccountScope,
  createTrackerAccountGuard,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'
import { reportWorkflowDialogFailure } from '../../../store/conflict'
import useTrackerStore, { getTrackerConflictAction } from '../../../store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'
import { readCompanyMembers } from '@/store/tracker/company-reads'
import { useAddDraft } from './use-add-draft'
import { useJobProfile } from '../job-editor/use-job-profile'
import { buildJobPayload, validateAddJobForm } from './utils'

export function useAddJob(inline = false, embedded = false) {
  const scope = getTrackerAccountScope()

  const { addDrawerOpen, closeAddDrawer, prependJob, quickAdd } =
    useTrackerStore(
      useShallow((state) => ({
        addDrawerOpen: state.addDrawerOpen,
        closeAddDrawer: state.closeAddDrawer,
        prependJob: state.prependJob,
        quickAdd: state.quickAdd,
      })),
    )

  const isMobile = useIsMobile()

  const { formData, setFormData, addInitialStatus, clearDraft } =
    useAddDraft(inline)

  const [submitting, setSubmitting] = useState(false)
  const [pendingTerminal, setPendingTerminal] = useState(false)
  const [duplicateId, setDuplicateId] = useState<string | null>(null)
  const createButtonRef = useRef<HTMLButtonElement>(null)
  const profile = useJobProfile(formData, setFormData, inline || addDrawerOpen)

  const submitJob = async () => {
    setSubmitting(true)

    try {
      assertTrackerAccountScope(scope)

      const { workflow, needsSubmission } = startJobWorkflow(formData.status)

      const newJob = await createCompany(
        buildJobPayload(formData, workflow),
        createTrackerAccountGuard(scope),
      )

      prependJob(newJob, scope)
      clearDraft()

      const openJob = () => {
        if (isTrackerAccountScopeCurrent(scope))
          useTrackerStore.getState().openJobDrawer(newJob)
      }

      if (needsSubmission || (embedded && !quickAdd)) openJob()
      if (needsSubmission)
        useTrackerStore
          .getState()
          .requestSubmission(newJob.id)
          .catch(reportWorkflowDialogFailure)

      toast.success('已添加职位', {
        action:
          embedded && quickAdd && !needsSubmission
            ? { label: '查看职位', onClick: openJob }
            : undefined,
      })
    } catch (error) {
      if (!isTrackerAccountScopeCurrent(scope)) return

      console.error('Failed to add job:', error)

      toast.error('添加失败', {
        description: getTrackerErrorMessage(error),
        action: getTrackerConflictAction(error, closeAddDrawer),
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = async () => {
    if (submitting || profile.extracting) return

    if (!validateAddJobForm(formData)) {
      const field = formData.position.trim() ? 'company' : 'position'

      document.getElementById(embedded ? `add-${field}` : field)?.focus()

      return
    }

    if (formData.tracker_company_id) {
      setSubmitting(true)

      try {
        const members = await readCompanyMembers(formData.tracker_company_id)

        assertTrackerAccountScope(scope)

        const duplicate = members.find(
          (row) =>
            (row.recruitment_batch ?? '').trim() ===
              formData.recruitment_batch.trim() &&
            row.position.trim().toLocaleLowerCase() ===
              formData.position.trim().toLocaleLowerCase(),
        )

        if (duplicate) {
          setDuplicateId(duplicate.id)

          return
        }
      } catch (error) {
        if (isTrackerAccountScopeCurrent(scope))
          toast.error('检查已有岗位失败', {
            description: getTrackerErrorMessage(error),
          })

        return
      } finally {
        if (isTrackerAccountScopeCurrent(scope)) setSubmitting(false)
      }
    }

    if (isTerminalStatus(formData.status)) {
      setPendingTerminal(true)

      return
    }

    await submitJob()
  }

  const handleOpenChange = (
    open: boolean,
    details?: Parameters<
      NonNullable<ComponentProps<typeof Drawer>['onOpenChange']>
    >[1],
  ) => {
    // 手机端 Base UI 抽屉不在 Radix 确认框的浮层树里；取消确认不能关闭表单。
    if (
      !open &&
      (submitting ||
        pendingTerminal ||
        duplicateId !== null ||
        (details?.reason === 'escape-key' &&
          details.event.target instanceof Element &&
          details.event.target.closest(
            '[role="alertdialog"], [role="listbox"], [data-slot="popover-content"]',
          )))
    ) {
      details?.cancel()

      return
    }
    if (!open) closeAddDrawer()
  }

  return {
    addDrawerOpen,
    closeAddDrawer,
    addInitialStatus,
    isMobile,
    mode: 'add' as const,
    ...profile,
    submitting,
    pendingTerminal,
    setPendingTerminal,
    duplicateId,
    setDuplicateId,
    createButtonRef,
    submitJob,
    handleSubmit,
    handleCancel: clearDraft,
    handleOpenChange,
  }
}
