import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type {
  AtsEvaluationResult,
  FindingsGroup,
  Suggestion,
} from '../contracts/ats'
import {
  ensureAtsFindingsHaveSuggestions,
  suggestionChanges,
} from '../domain/ats/result/persisted-findings'
import {
  planSuggestionEdits,
  type SuggestionEdits,
} from '../domain/ats/result/selection'

interface ResumeTarget {
  resumeId: string
  resumeType: 'online' | 'offline'
  resume: ResumeSchema
}

export type ProgressReport = Pick<
  AtsEvaluationResult,
  'id' | 'user_id' | 'resume_id'
>

interface FieldReceipt {
  resume: ResumeSchema
  progress?: { status: 'saved'; findings: Record<string, unknown> }
}

interface AdoptionPorts {
  saveFields(
    target: ResumeTarget,
    changes: Suggestion[],
    current: () => boolean,
    report: ProgressReport,
    progress: ReturnType<typeof suggestionChanges>,
  ): Promise<FieldReceipt | undefined>
  saveFindings(
    report: ProgressReport,
    changes: ReturnType<typeof suggestionChanges>,
  ): Promise<Record<string, unknown>>
}

export interface ReportSession {
  guard(owner: string): () => boolean
  visible(): Pick<AtsEvaluationResult, 'id' | 'findings'> | null
  confirm(id: number, findings: FindingsGroup): void
}

export function createSuggestionAdoption(
  session: ReportSession,
  ports: AdoptionPorts,
) {
  async function adoptSuggestions(
    target: ResumeTarget,
    report: AtsEvaluationResult,
    selection: SuggestionEdits,
    onResumeSaved: (resume: ResumeSchema) => void,
  ) {
    if (report.resume_id !== target.resumeId)
      throw new Error('报告和当前简历不匹配，请重新选择。')

    const current = session.guard(report.user_id)

    const { edits, fields } = planSuggestionEdits(
      report.findings,
      target.resume,
      selection,
    )

    if (!current() || session.visible()?.id !== report.id)
      throw new Error('报告已切换，请重新读取。')

    const changes = suggestionChanges(report.findings, edits)

    const receipt = fields.length
      ? await ports.saveFields(target, fields, current, report, changes)
      : undefined

    if (!current() || (fields.length && !receipt)) return false

    if (receipt && session.visible()?.id === report.id)
      onResumeSaved(receipt.resume)

    // 云端正文和进度在同一个事务提交。正文已相同或只写本地时，仅更新报告。
    const saved =
      receipt?.progress?.findings ?? (await ports.saveFindings(report, changes))

    if (!current()) return false

    session.confirm(report.id, ensureAtsFindingsHaveSuggestions(saved))

    return session.visible()?.id === report.id
  }

  return {
    normalizeReport: (report: AtsEvaluationResult) => ({
      ...report,
      findings: ensureAtsFindingsHaveSuggestions(report.findings),
    }),
    adoptSuggestions,
  }
}
