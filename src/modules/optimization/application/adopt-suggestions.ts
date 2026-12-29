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
  | { status: 'report-conflict' | 'sync-conflict' | 'synced' }
  | { status: 'sync-failed'; cause: unknown }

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

    const receipt: FieldReceipt | undefined = fields.length
      ? await ports.saveFields(target, fields, current, report, changes)
      : undefined

    if ((fields.length && !receipt) || !current())
      return { status: 'account-changed' }

    const progress = receipt?.progress

    if (receipt && session.visible()?.id === report.id)
      onResumeSaved(receipt.resume)
    if (!current()) return { status: 'account-changed' }

    const pending = { ...appliedDrafts.get(report.findings), ...edits }

    // 离线写入或已在其他窗口同步时不会走云端联合事务，此时单独核实报告。
    if (progress?.status !== 'saved')
      appliedDrafts.set(report.findings, pending)

    let saved: Record<string, unknown> | null

    try {
      saved = progress
        ? progress.findings
        : await ports.saveFindings(report, changes)
    } catch (cause) {
      if (!current()) return { status: 'account-changed' }

      return { status: 'sync-failed', cause }
    }

    if (!current()) return { status: 'account-changed' }

    const latest = session.cachedFindings(report.id)

    if (saved === null || (latest && latest !== report.findings))
      return { status: receipt ? 'report-conflict' : 'sync-conflict' }

    const normalized = ensureAtsFindingsHaveSuggestions(saved, origins)

    for (const id of Object.keys(edits)) delete pending[id]

    if (Object.keys(pending).length) appliedDrafts.set(normalized, pending)

    session.confirm(report.id, normalized)

    return receipt
      ? { status: 'saved', resume: receipt.resume }
      : { status: 'synced' }
  }

  return {
    normalizeReport,
    adoptSuggestions,
    appliedSuggestionDrafts: (report: AtsEvaluationResult | null) =>
      report && appliedDrafts.get(report.findings),
  }
}
