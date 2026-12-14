import type { Suggestion } from '../types'
import type { Issue } from '../components/analysis/source-document/utils'
import { useState } from 'react'
import { getErrorMessage } from '@/utils/error'
import {
  buildBatchOptimizationResult,
  reviewItems,
} from '../components/advanced-tools/formatter/utils'
import { saveChanges } from '../components/advanced-tools/formatter/save'
import useAtsStore from '../store'

export function useIssueSave(issue: Issue, onSaved: () => void) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const reportId = useAtsStore((s) => s.currentAtsConfig?.id)

  async function apply(suggestions: Suggestion[]) {
    const state = useAtsStore.getState()
    const report = state.currentAtsConfig
    const context = state.advancedToolResumeContext

    if (!report || report.id !== reportId || saving) return
    if (!context || context.resumeId !== report.resume_id) {
      setError('请先重新加载简历原文。')

      return
    }

    const current = state.isReportAccountCurrent()

    const edits = Object.fromEntries(
      suggestions.map((suggestion, i) => [
        issue.finding.id + ':' + i,
        suggestion,
      ]),
    )

    setSaving(true)
    setError('')

    try {
      const items = reviewItems(report.findings, context.resume, edits).filter(
        (item) => edits[item.id],
      )

      if (!items.length || items.some((item) => item.stale))
        throw new Error('原文已变化，请重新检测。')
      if (items.some((item) => !item.ready))
        throw new Error('请先补全需要核对的字段。')

      const batch = buildBatchOptimizationResult(
        items,
        items.map((item) => item.id),
      )

      const saved = await saveChanges(
        context,
        report,
        batch.chosen,
        batch.edits,
        state.setAdvancedToolResumeContext,
      )

      if (saved) onSaved()
    } catch (e) {
      if (current()) setError(getErrorMessage(e, '保存失败，请重试'))
    } finally {
      setSaving(false)
    }
  }

  return { saving, error, apply, clearError: () => setError('') }
}
