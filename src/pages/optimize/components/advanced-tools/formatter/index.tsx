import type { ResumeToolContext } from '@/features/optimization-tools/types'
import type { FindingsGroup, Suggestion } from '@/pages/optimize/types'
import { ListChecks } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogHeader,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { updateAtsConfig } from '@/lib/supabase/resume/ats'
import useAtsStore from '@/pages/optimize/store'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { formatToolError } from '@/features/optimization-tools/config'
import {
  ToolEmptyState,
  ToolMetaBadge,
  ToolPanelBody,
  ToolPanelCard,
  ToolPanelHeader,
} from '../shared/primitives'
import FormatterFindingCard from './finding-card'
import {
  applySuggestionsToResume,
  buildBatchOptimizationResult,
  markAppliedSuggestionsAsFixed,
  updateFindingPendingSuggestions,
} from './utils'

interface FormatterToolProps {
  onResumeUpdated: (nextContext: ResumeToolContext) => void
  resumeContext: ResumeToolContext
}

function FormatterTool({ onResumeUpdated, resumeContext }: FormatterToolProps) {
  const reduced = useReducedMotion()
  const [applying, setApplying] = useState(false)

  const [editableFindings, setEditableFindings] =
    useState<FindingsGroup | null>(null)

  const actionButtonRef = useRef<HTMLButtonElement | null>(null)
  const currentAtsConfig = useAtsStore((s) => s.currentAtsConfig)
  const update = useAtsStore((s) => s.update)

  const activeAtsConfig = useMemo(() => {
    if (currentAtsConfig?.resume_id === resumeContext.resumeId) {
      return currentAtsConfig
    }

    return resumeContext.atsConfig
  }, [currentAtsConfig, resumeContext.atsConfig, resumeContext.resumeId])

  useEffect(() => {
    setEditableFindings(activeAtsConfig?.findings ?? null)
  }, [activeAtsConfig])

  const effectiveFindings =
    editableFindings ?? activeAtsConfig?.findings ?? null

  const batchResult = useMemo(
    () => buildBatchOptimizationResult(effectiveFindings),
    [effectiveFindings],
  )

  const handleSuggestionsChange = (
    findingId: string,
    suggestions: Suggestion[],
  ) => {
    if (!effectiveFindings) {
      return
    }

    setEditableFindings(
      updateFindingPendingSuggestions(
        effectiveFindings,
        findingId,
        suggestions,
      ),
    )
  }

  const handleApply = async () => {
    if (!activeAtsConfig) {
      toast.error('请先完成当前简历的问题分析')

      return
    }

    if (batchResult.pendingIssueCount === 0) {
      toast.success('当前没有待处理的自动修复建议')

      return
    }

    if (batchResult.autoApplicableSuggestionCount === 0) {
      toast.info(
        batchResult.requiresInputSuggestionCount > 0
          ? '请先在下方补充真实信息，再应用建议'
          : '剩余问题存在同字段冲突，请逐条确认',
      )

      return
    }

    const findingsToApply = editableFindings ?? activeAtsConfig.findings

    const nextFindings = markAppliedSuggestionsAsFixed(
      findingsToApply,
      batchResult.appliedSuggestionIds,
    )

    const isCurrent = useAtsStore.getState().isReportAccountCurrent()

    setApplying(true)

    try {
      let updatedResume

      if (resumeContext.resumeType === 'online') {
        const { syncAutomergeDocument } =
          await import('@/lib/automerge/document/sync')

        if (!isCurrent()) return

        const patch = await syncAutomergeDocument(
          resumeContext.resumeId,
          batchResult.suggestionsToApply,
        )

        updatedResume = { ...resumeContext.resume, ...patch }
      } else {
        const { updateOfflineResume } =
          await import('@/lib/offline-resume-manager')

        if (!isCurrent()) return

        updatedResume = applySuggestionsToResume(
          resumeContext.resume,
          batchResult.suggestionsToApply,
        )

        await updateOfflineResume(resumeContext.resumeId, updatedResume)
      }

      if (!isCurrent()) return

      await updateAtsConfig(activeAtsConfig.id, { findings: nextFindings })

      if (!isCurrent()) return

      const nextAtsConfig = { ...activeAtsConfig, findings: nextFindings }

      update('findings', nextFindings, activeAtsConfig.id)

      if (useAtsStore.getState().currentAtsConfig?.id !== activeAtsConfig.id)
        return

      setEditableFindings(nextFindings)

      onResumeUpdated({
        ...resumeContext,
        atsConfig: nextAtsConfig,
        resume: updatedResume,
      })

      if (!reduced)
        import('@/utils/confetti')
          .then(({ startConfetti }) => startConfetti(actionButtonRef))
          .catch(() => {})

      toast.success(
        batchResult.conflictedSuggestionCount > 0 ||
          batchResult.requiresInputSuggestionCount > 0
          ? `已应用 ${batchResult.autoApplicableSuggestionCount} 条优化，剩余建议请补充或逐条确认`
          : `已应用 ${batchResult.autoApplicableSuggestionCount} 条建议`,
      )
    } catch (error) {
      if (isCurrent()) toast.error(formatToolError(error))
    } finally {
      setApplying(false)
    }
  }

  const count = batchResult.autoApplicableSuggestionCount

  const fields = [
    ...new Map(
      batchResult.suggestionsToApply.map(({ locate }) => [
        locate.path,
        [locate.sectionLabel, locate.itemLabel, locate.fieldLabel]
          .filter(Boolean)
          .join(' / ') || locate.path,
      ]),
    ).entries(),
  ]

  const review =
    batchResult.requiresInputSuggestionCount +
    batchResult.conflictedSuggestionCount

  return (
    <div className='space-y-6'>
      {activeAtsConfig && batchResult.pendingIssueCount > 0 && (
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <p className='text-sm text-muted-foreground' role='status'>
            可应用 {count} 条建议{review > 0 && `，另有 ${review} 条需确认`}
          </p>
          {count > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  ref={actionButtonRef}
                  disabled={applying}
                  aria-busy={applying}
                >
                  {applying ? '正在应用' : '核对修改'}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>将修改当前简历</AlertDialogTitle>
                  <AlertDialogDescription>
                    本次涉及 {fields.length} 个字段。
                    {review > 0 && '需要补充或存在冲突的建议将保留。'}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <ul className='max-h-[40dvh] space-y-2 overflow-y-auto text-sm break-words'>
                  {fields.map(([path, field]) => (
                    <li key={path}>{field}</li>
                  ))}
                </ul>
                <AlertDialogFooter>
                  <AlertDialogCancel>取消</AlertDialogCancel>
                  <AlertDialogAction disabled={applying} onClick={handleApply}>
                    应用 {count} 条建议
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      )}
      {!activeAtsConfig ? (
        <ToolEmptyState
          title='当前简历还没有问题分析结果'
          description='请先在页面顶部运行检测。'
        />
      ) : batchResult.pendingIssueCount === 0 ? (
        <ToolEmptyState title='没有待处理的建议' />
      ) : (
        <ToolPanelCard>
          <ToolPanelHeader
            title='待处理建议'
            description='同一字段有多条建议时，优先应用严重程度较高的一条，其余需逐项确认。'
            icon={ListChecks}
            badge={
              <ToolMetaBadge tone='warning'>{`${batchResult.pendingIssueCount} 个问题待处理`}</ToolMetaBadge>
            }
          />
          <ToolPanelBody className='space-y-0'>
            {batchResult.items.map((item) => (
              <FormatterFindingCard
                key={item.findingId}
                item={item}
                onSuggestionsChange={handleSuggestionsChange}
              />
            ))}
          </ToolPanelBody>
        </ToolPanelCard>
      )}
    </div>
  )
}

export default FormatterTool
