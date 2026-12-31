import { GitBranch, History, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { useCollaborationStore } from '@/modules/collaboration/store/session'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { cn } from '@/lib/utils'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useResumeStore from '@/modules/resume/store/form'
import { Popover, PopoverAnchor } from '@/components/ui/popover'
import { VariantLineagePopover } from './variant-lineage-button'
import { QuickSaveVersionDialog } from './quick-save-version-dialog'

export function ResumeHistoryVersionDropdown({
  reviewActive = false,
}: {
  reviewActive?: boolean
}) {
  const isMobile = useIsMobile()
  const navigate = useNavigate()
  const resumeId = useCurrentResumeStore((state) => state.resumeId)
  const isInitialized = useResumeStore((state) => state.isInitialized)

  // 快速保存会冻结当前评论，协作中的访客仍在使用这个版本。
  const collaborating = useCollaborationStore(
    (state) => state.resumeId === resumeId && Boolean(state.role),
  )

  const parentId = useResumeStore((state) =>
    state.currentResumeId === resumeId ? state.documentParentResumeId : null,
  )

  const triggerRef = useRef<HTMLButtonElement>(null)
  const [lineageOpen, setLineageOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  const [quickSaveResumeId, setQuickSaveResumeId] = useState<string | null>(
    null,
  )

  const pendingQuickSaveResumeIdRef = useRef<string | null>(null)

  const isOffline = Boolean(resumeId) && isOfflineResumeId(resumeId!)

  const canUseHistory =
    Boolean(resumeId) && !isOffline && isInitialized && !reviewActive

  const activeResumeIdRef = useRef(resumeId)
  const canUseHistoryRef = useRef(canUseHistory)

  activeResumeIdRef.current = resumeId
  canUseHistoryRef.current = canUseHistory

  const disabledReason = !resumeId
    ? '当前未选择简历'
    : isOffline
      ? '离线简历暂不支持历史版本'
      : reviewActive
        ? '请先切回当前工作版本'
        : undefined

  const openHistory = () => {
    if (!canUseHistory || !resumeId) return

    navigate('/history')
  }

  useEffect(() => {
    pendingQuickSaveResumeIdRef.current = null
    setLineageOpen(false)
    setQuickSaveResumeId(null)
  }, [resumeId, canUseHistory])

  useEffect(() => {
    return () => {
      pendingQuickSaveResumeIdRef.current = null
    }
  }, [])

  const openQuickSave = () => {
    if (!canUseHistory || !resumeId) return

    const capturedResumeId = resumeId

    pendingQuickSaveResumeIdRef.current = capturedResumeId
    setMenuOpen(false)
  }

  return (
    <>
      <Popover open={lineageOpen} onOpenChange={setLineageOpen}>
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverAnchor asChild>
            <DropdownMenuTrigger asChild>
              <Button
                ref={triggerRef}
                aria-label='历史版本'
                aria-description={disabledReason}
                variant='outline'
                size={isMobile ? 'icon' : 'sm'}
                className={cn(isMobile && 'size-9')}
                disabled={!canUseHistory}
              >
                <History data-icon='inline-start' />
                {!isMobile && <span>版本</span>}
              </Button>
            </DropdownMenuTrigger>
          </PopoverAnchor>
          <DropdownMenuContent
            align='start'
            side='bottom'
            className='w-max min-w-44'
            onCloseAutoFocus={(event) => {
              if (lineageOpen) {
                event.preventDefault()

                return
              }

              const pendingResumeId = pendingQuickSaveResumeIdRef.current

              if (!pendingResumeId) return

              event.preventDefault()
              pendingQuickSaveResumeIdRef.current = null

              if (
                activeResumeIdRef.current === pendingResumeId &&
                canUseHistoryRef.current
              )
                setQuickSaveResumeId(pendingResumeId)
            }}
          >
            <DropdownMenuItem onClick={openHistory}>
              <History data-icon='inline-start' />
              查看历史版本
            </DropdownMenuItem>
            <DropdownMenuItem disabled={collaborating} onSelect={openQuickSave}>
              <Save data-icon='inline-start' />
              {collaborating ? '协作结束后可快速保存' : '快速保存'}
            </DropdownMenuItem>
            {parentId && (
              <DropdownMenuItem onSelect={() => setLineageOpen(true)}>
                <GitBranch data-icon='inline-start' />
                查看派生关系
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {parentId && canUseHistory && (
          <VariantLineagePopover
            triggerRef={triggerRef}
            popoverOpen={lineageOpen}
            setPopoverOpen={setLineageOpen}
          />
        )}
      </Popover>
      {quickSaveResumeId && (
        <QuickSaveVersionDialog
          key={quickSaveResumeId}
          open
          onOpenChange={(open) => {
            if (!open) setQuickSaveResumeId(null)
          }}
          resumeId={quickSaveResumeId}
        />
      )}
    </>
  )
}
