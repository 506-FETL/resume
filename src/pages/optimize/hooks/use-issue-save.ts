import type { Suggestion } from '../types'
import type { Issue } from '../components/analysis/source-document/utils'
import { useState } from 'react'
import { getErrorMessage } from '@/utils/error'
import { saveChanges } from '../components/advanced-tools/formatter/save'
import useAtsStore, { useAtsReport } from '../store'

export function useIssueSave(issue: Issue, onSaved: () => void) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const reportId = useAtsReport().report?.id

  async function apply(suggestions: Suggestion[]) {
    const state = useAtsStore.getState()
    const report = state.selection()?.report
    const context = state.getAdvancedToolResumeContext()

    if (!report || report.id !== reportId || saving) return
    if (!context || context.resumeId !== report.resume_id) {
      setError('请先重新加载简历原文。')

      return
    }

    const current = state.isReportAccountCurrent()

    const edits = Object.fromEntries(
      suggestions.flatMap((suggestion, i) =>
        suggestion.fixed ? [] : [[issue.finding.id + ':' + i, suggestion]],
      ),
    )

    setSaving(true)
    setError('')

    try {
      const saved = await saveChanges(
        context,
        report,
        edits,
        state.setAdvancedToolResumeContext,
      )

      if (saved) onSaved()
    } catch (e) {
      if (!current()) return

      setError(getErrorMessage(e, '保存失败，请重试'))
    } finally {
      setSaving(false)
    }
  }

  return { saving, error, apply, clearError: () => setError('') }
}
