import type { JobDeletionTarget } from '@/modules/tracker/contracts/commands'
import { useSharedLayoutId } from '@/hooks/rendering/use-shared-layout-id'
import { DrawerEditForm, DrawerStageDetail } from './deferred-sections'
import { useSearchParams } from 'react-router-dom'
import type { ComponentProps } from 'react'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import type { DrawerTab } from '../../types'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import {
  useEffect,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'
import { useShallow } from 'zustand/react/shallow'
import type { Drawer } from '@/components/ui/drawer'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { APPLICATION_STATUS_ORDER } from '../../const'
import {
  captureJobDeletion,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
  isTrackerAccountScopeError,
} from '@/store/tracker/account-scope'
import { getTrackerConflictAction } from '../../store/conflict'
import useTrackerStore from '../../store'
import {
  changeStatusInView,
  showStatusChangeError,
} from '../../store/status-change'
import { selectTrackerDrawerJob } from '../../store/selectors'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

type ConfirmKind = 'reject' | 'delete' | 'jump-offer'

export function useJobDrawer(embedded?: 'board' | 'list') {
  const {
    selectedJob,
    drawerOpen,
    closeJobDrawer,
    saveJobFields,
    deleteJob,
    flushWorkflow,
  } = useTrackerStore(
    useShallow((state) => ({
      selectedJob: selectTrackerDrawerJob(state),
      drawerOpen: state.drawerOpen,
      closeJobDrawer: state.closeJobDrawer,
      saveJobFields: state.saveJobFields,
      deleteJob: state.deleteJob,
      flushWorkflow: state.flushWorkflow,
    })),
  )

  const isMobile = useIsMobile()
  const reduce = useReducedMotion()
  const underlineId = useSharedLayoutId()
  const [routeParams] = useSearchParams()
  const routeTab = routeParams.get('tab')
  const routeJobId = routeParams.get('jobId')
  const defaultTab = embedded === 'board' ? 'interview' : 'follow-up'
  const [activeTab, setActiveTab] = useState<DrawerTab>(defaultTab)
  const [isEditing, setIsEditing] = useState(false)
  const editOriginRef = useRef<'main' | 'description' | null>(null)

  const startEditing = (origin: 'main' | 'description' = 'main') => {
    editOriginRef.current = origin
    setIsEditing(true)
  }

  const [viewingStage, setViewingStage] = useState<ApplicationStatus | null>(
    null,
  )

  const [deleteTarget, setDeleteTarget] = useState<JobDeletionTarget | null>(
    null,
  )

  const [confirmKind, setConfirmKind] = useState<ConfirmKind>('reject')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const confirmTriggerRef = useRef<HTMLElement | null>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const drawerTriggerRef = useRef<HTMLElement | null>(null)
  const tabElementsRef = useRef(new Map<DrawerTab, HTMLButtonElement>())

  const setCloseButtonRef = useCallback(
    (element: HTMLButtonElement | null) => {
      closeButtonRef.current = element

      if (!element || !drawerOpen) return

      const focused = document.activeElement
      const popup = element.closest('[data-slot="drawer-popup"]')

      if (editOriginRef.current || popup?.contains(focused)) return

      if (focused instanceof HTMLElement)
        drawerTriggerRef.current =
          focused === document.body || focused === document.documentElement
            ? null
            : focused

      // Portal 可能晚于父组件 effect 挂载，在节点就绪时先交接焦点再隐藏背景。
      element.focus({ preventScroll: true })
    },
    [drawerOpen],
  )

  useLayoutEffect(() => {
    if (!drawerOpen) return

    setActiveTab(
      selectedJob?.id === routeJobId &&
        (routeTab === 'documents' ||
          routeTab === 'interview' ||
          routeTab === 'description' ||
          routeTab === 'follow-up')
        ? routeTab
        : defaultTab,
    )

    editOriginRef.current = null
    setIsEditing(false)
    setViewingStage(null)
    setConfirmOpen(false)
  }, [selectedJob?.id, drawerOpen, routeJobId, routeTab, defaultTab])

  // 拖动和详情菜单都会先显示新阶段，只有收到新版本才退出历史查看。
  const confirmedStageRef = useRef(selectedJob)

  useLayoutEffect(() => {
    const previous = confirmedStageRef.current

    if (previous && selectedJob && previous.id === selectedJob.id) {
      if (previous.workflow_revision === selectedJob.workflow_revision) return
      if (previous.status !== selectedJob.status) setViewingStage(null)
    }

    confirmedStageRef.current = selectedJob
  }, [selectedJob])

  useEffect(() => {
    if (!drawerOpen) return

    if (isEditing) DrawerEditForm.preload().catch(() => {})
    else if (
      activeTab === 'interview' &&
      (viewingStage ?? selectedJob?.status) !== 'applied'
    )
      DrawerStageDetail.preload().catch(() => {})
  }, [activeTab, drawerOpen, isEditing, selectedJob?.status, viewingStage])

  useLayoutEffect(() => {
    if (!drawerOpen || isEditing || !editOriginRef.current) return

    const trigger = document.querySelector<HTMLElement>(
      `[data-tracker-edit="${editOriginRef.current}"]`,
    )

    editOriginRef.current = null
    trigger?.focus({ preventScroll: true })
  }, [drawerOpen, isEditing])

  const finishEditing = () => setIsEditing(false)

  const handleOpenChange = (
    newOpen: boolean,
    details?: Parameters<
      NonNullable<ComponentProps<typeof Drawer>['onOpenChange']>
    >[1],
  ) => {
    // Radix Select 可能把后续点击重定向到 body；上层弹窗退出前不能因此关闭抽屉。
    if (
      !newOpen &&
      (details?.reason === 'escape-key' ||
        details?.reason === 'outside-press') &&
      document.querySelector(
        '[data-slot="dialog-content"], [role="alertdialog"]',
      )
    ) {
      details.cancel()

      return
    }

    // Radix 可能先卸载日历节点，用原始事件路径识别浮层，Esc 只关闭当前层。
    if (
      !newOpen &&
      details?.reason === 'escape-key' &&
      details.event
        .composedPath()
        .some(
          (node) =>
            node instanceof Element &&
            node.matches(
              '[data-slot="dialog-content"], [role="alertdialog"], [role="listbox"], [role="menu"], [data-slot="popover-content"]',
            ),
        )
    ) {
      details.cancel()

      return
    }
    if (!newOpen && isEditing && details?.reason === 'escape-key') {
      details.cancel()
      finishEditing()

      return
    }
    if (!newOpen) {
      closeJobDrawer()
    }
  }

  const handleProgressChange = (newStatus: ApplicationStatus) => {
    if (!selectedJob) return

    changeStatusInView(
      selectedJob.id,
      newStatus,
      isMobile,
      selectedJob.workflow_revision,
    ).catch(showStatusChangeError)
  }

  const openConfirmation = (kind: ConfirmKind) => {
    setDeleteTarget(
      kind === 'delete' && selectedJob ? captureJobDeletion(selectedJob) : null,
    )

    setConfirmKind(kind)
    setConfirmOpen(true)
  }

  // 预览与推进分开；状态动作继续经过原有终态、投递与恢复流程。
  const handleStageJump = (target: ApplicationStatus) => {
    if (!selectedJob || target === selectedJob.status) return
    if (target === 'offer') {
      openConfirmation('jump-offer')

      return
    }
    if (target === 'rejected') {
      openConfirmation('reject')

      return
    }

    handleProgressChange(target)
  }

  const handleStepBack = () => {
    if (!selectedJob) return

    const idx = APPLICATION_STATUS_ORDER.indexOf(selectedJob.status)

    if (idx > 0) handleProgressChange(APPLICATION_STATUS_ORDER[idx - 1])
  }

  const handleReject = () => {
    if (!selectedJob || selectedJob.status === 'rejected') return

    handleProgressChange('rejected')
    setConfirmOpen(false)
  }

  const handleDelete = async () => {
    if (!deleteTarget || selectedJob?.id !== deleteTarget.id) return

    setConfirmOpen(false)

    try {
      await deleteJob(deleteTarget)
      toast.success('已删除该职位')
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      toast.error('删除失败', { description: getTrackerErrorMessage(error) })
    }
  }

  const handleArchive = async () => {
    if (!selectedJob) return

    const next = !selectedJob.archived
    const scope = getTrackerAccountScope()

    const save = async (archived: boolean) => {
      if (!isTrackerAccountScopeCurrent(scope)) return false

      try {
        await saveJobFields(
          selectedJob.id,
          { archived },
          { ...selectedJob, archived: !archived },
        )

        return isTrackerAccountScopeCurrent(scope)
      } catch (error) {
        if (isTrackerAccountScopeCurrent(scope))
          toast.error(archived ? '归档失败' : '取消归档失败', {
            description: getTrackerErrorMessage(error),
            action: getTrackerConflictAction(error),
          })

        return false
      }
    }

    if (await save(next))
      toast.success(next ? '已归档职位' : '已取消归档', {
        action: {
          label: '撤销',
          onClick: () => {
            save(!next)
          },
        },
      })
  }

  return {
    selectedJob,
    drawerOpen,
    flushWorkflow,
    isMobile,
    reduce,
    underlineId,
    activeTab,
    setActiveTab,
    isEditing,
    startEditing,
    viewingStage,
    setViewingStage,
    deleteTarget,
    confirmKind,
    confirmOpen,
    setConfirmOpen,
    confirmTriggerRef,
    closeButtonRef,
    drawerTriggerRef,
    tabElementsRef,
    setCloseButtonRef,
    handleOpenChange,
    finishEditing,
    handleProgressChange,
    openConfirmation,
    handleStageJump,
    handleStepBack,
    handleReject,
    handleDelete,
    handleArchive,
  }
}
