import { isTerminalStatus } from '@/modules/tracker/domain/process/status'
import { startJobWorkflow } from '@/modules/tracker/domain/process/workflow'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { createCompany } from '@/composition/tracker/jobs'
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

  const submitting = useTrackerStore((state) => Boolean(state.pendingAdd))
  const [pendingTerminal, setPendingTerminal] = useState(false)
  const [duplicateId, setDuplicateId] = useState<string | null>(null)
  const createButtonRef = useRef<HTMLButtonElement>(null)
  const profile = useJobProfile(formData, setFormData, inline || addDrawerOpen)

  async function canCreateForCompany(companyId: string) {
    try {
      const members = await readCompanyMembers(companyId)

      assertTrackerAccountScope(scope)

      const duplicate = members.find(
        (row) =>
          (row.recruitment_batch ?? '').trim() ===
            formData.recruitment_batch.trim() &&
          row.position.trim().toLocaleLowerCase() ===
            formData.position.trim().toLocaleLowerCase(),
      )

      if (duplicate) setDuplicateId(duplicate.id)

      return !duplicate
    } catch (error) {
      if (isTrackerAccountScopeCurrent(scope))
        toast.error('检查已有岗位失败', {
          description: getTrackerErrorMessage(error),
        })

      return false
    }
  }

  async function submitJob(confirmed: boolean) {
    if (
      useTrackerStore.getState().pendingAdd ||
      profile.extracting ||
      !isTrackerAccountScopeCurrent(scope)
    )
      return

    if (!validateAddJobForm(formData)) {
      const field = formData.position.trim() ? 'company' : 'position'

      document.getElementById(embedded ? `add-${field}` : field)?.focus()

      return
    }

    // 收起、换视图都会卸载表单，查重和创建必须共用同一次提交状态。
    useTrackerStore.setState({ pendingAdd: formData })

    try {
      if (!confirmed) {
        if (
          formData.tracker_company_id &&
          !(await canCreateForCompany(formData.tracker_company_id))
        )
          return

        if (isTerminalStatus(formData.status)) {
          setPendingTerminal(true)

          return
        }
      }

      const { workflow, needsSubmission } = startJobWorkflow(formData.status)

      const newJob = await createCompany(
        buildJobPayload(formData, workflow),
        createTrackerAccountGuard(scope),
      )

      prependJob(newJob, scope)

      const cleared = clearDraft()

      const openJob = () => {
        if (isTrackerAccountScopeCurrent(scope))
          useTrackerStore.getState().openJobDrawer(newJob)
      }

      if (cleared && (needsSubmission || (embedded && !quickAdd))) openJob()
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
      if (useTrackerStore.getState().pendingAdd === formData)
        useTrackerStore.setState({ pendingAdd: null })
    }
  }

  const handleOpenChange = (open: boolean) => {
    if (!open && !submitting && !pendingTerminal && duplicateId === null)
      closeAddDrawer()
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
    submitJob: () => submitJob(true),
    handleSubmit: () => submitJob(false),
    handleCancel: clearDraft,
    handleOpenChange,
  }
}
