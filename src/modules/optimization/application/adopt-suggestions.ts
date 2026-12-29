import isEqual from 'es-toolkit/compat/isEqual'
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
  confirm(id: number, findings: FindingsGroup, origins: SuggestionOrigins): void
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
  const appliedDrafts = new Map<number, SuggestionEdits>()

  function normalizeReport(report: AtsEvaluationResult) {
    // 来源与报告保存在同一条查询结果里，复用建议对象不会改变原始下标。
    const suggestionOrigins: SuggestionOrigins = {}

    return {
      ...report,
      findings: ensureAtsFindingsHaveSuggestions(
        report.findings,
        suggestionOrigins,
      ),
      suggestionOrigins,
    }
  }

  async function adoptSuggestions(
    target: ResumeTarget,
    report: AtsEvaluationResult & { suggestionOrigins?: SuggestionOrigins },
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

    const changes = suggestionChanges(
      report.findings,
      edits,
      report.suggestionOrigins ?? {},
    )

    if (!current() || session.visible()?.id !== report.id)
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

    const pending = { ...appliedDrafts.get(report.id), ...edits }

    // 离线写入或已在其他窗口同步时不会走云端联合事务，此时单独核实报告。
    if (progress?.status !== 'saved') appliedDrafts.set(report.id, pending)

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

    if (saved === null || (latest && !isEqual(latest, report.findings)))
      return { status: receipt ? 'report-conflict' : 'sync-conflict' }

    const origins: SuggestionOrigins = {}
    const normalized = ensureAtsFindingsHaveSuggestions(saved, origins)

    for (const id of Object.keys(edits)) delete pending[id]

    if (Object.keys(pending).length) appliedDrafts.set(report.id, pending)
    else appliedDrafts.delete(report.id)

    session.confirm(report.id, normalized, origins)

    return receipt
      ? { status: 'saved', resume: receipt.resume }
      : { status: 'synced' }
  }

  return {
    normalizeReport,
    clearDrafts: () => appliedDrafts.clear(),
    adoptSuggestions,
    appliedSuggestionDrafts: (report: AtsEvaluationResult | null) =>
      report && appliedDrafts.get(report.id),
  }
}
