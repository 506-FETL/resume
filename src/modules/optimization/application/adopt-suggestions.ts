import type { ResumeSchema } from '@/modules/resume/contracts/schema/form'
import type {
  AtsEvaluationResult,
  FindingsGroup,
  Suggestion,
} from '../contracts/ats'
import {
  ensureAtsFindingsHaveSuggestions,
  type SuggestionOrigins,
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

interface AdoptionPorts {
  saveFields(
    target: ResumeTarget,
    changes: Suggestion[],
    current: () => boolean,
  ): Promise<ResumeSchema | undefined>
  saveFindings(
    report: Pick<AtsEvaluationResult, 'id' | 'user_id' | 'resume_id'>,
    changes: ReturnType<typeof suggestionChanges>,
  ): Promise<Record<string, unknown> | null>
}

export interface ReportSession {
  guard(owner: string): () => boolean
  visible(): Pick<AtsEvaluationResult, 'id' | 'findings'> | null
  cachedFindings(id: number): FindingsGroup | undefined
  confirm(id: number, findings: FindingsGroup): void
}

type AdoptionOutcome =
  | { status: 'saved'; resume: ResumeSchema }
  | { status: 'account-changed' }
  | { status: 'report-conflict' }
  | { status: 'report-pending'; cause: unknown }

export function createSuggestionAdoption(
  session: ReportSession,
  ports: AdoptionPorts,
) {
  const origins: SuggestionOrigins = new WeakMap()
  // 自定义值只随对应报告的内存实例保留，不能覆盖确认时读取的原建议。
  const appliedDrafts = new WeakMap<FindingsGroup, SuggestionEdits>()

  function normalizeReport(report: AtsEvaluationResult) {
    return {
      ...report,
      findings: ensureAtsFindingsHaveSuggestions(report.findings, origins),
    }
  }

  async function adoptSuggestions(
    target: ResumeTarget,
    report: AtsEvaluationResult,
    selection: SuggestionEdits,
    onResumeSaved: (resume: ResumeSchema) => void,
  ): Promise<AdoptionOutcome> {
    if (report.resume_id !== target.resumeId)
      throw new Error('报告和当前简历不匹配，请重新选择。')

    const current = session.guard(report.user_id)

    const { edits, fields } = planSuggestionEdits(
      report.findings,
      target.resume,
      selection,
    )

    const changes = suggestionChanges(report.findings, edits, origins)

    if (!current() || session.visible()?.findings !== report.findings)
      throw new Error('报告已切换，请重新读取。')

    const resume = fields.length
      ? await ports.saveFields(target, fields, current)
      : target.resume

    if (!resume || !current()) return { status: 'account-changed' }
    if (session.visible()?.id === report.id) onResumeSaved(resume)
    if (!current()) return { status: 'account-changed' }

    // 从这里起正文已确认。补记报告失败时，重试只提交仍未完成的步骤。
    const pending = { ...appliedDrafts.get(report.findings), ...edits }

    appliedDrafts.set(report.findings, pending)

    try {
      const saved = await ports.saveFindings(report, changes)

      if (!current()) return { status: 'account-changed' }

      const latest = session.cachedFindings(report.id)

      if (saved === null || (latest && latest !== report.findings))
        return { status: 'report-conflict' }

      const normalized = ensureAtsFindingsHaveSuggestions(saved, origins)

      for (const id of Object.keys(edits)) delete pending[id]

      if (Object.keys(pending).length) appliedDrafts.set(normalized, pending)

      session.confirm(report.id, normalized)

      return { status: 'saved', resume }
    } catch (cause) {
      if (!current()) return { status: 'account-changed' }

      return { status: 'report-pending', cause }
    }
  }

  return {
    normalizeReport,
    adoptSuggestions,
    appliedSuggestionDrafts: (report: AtsEvaluationResult | null) =>
      report && appliedDrafts.get(report.findings),
  }
}
