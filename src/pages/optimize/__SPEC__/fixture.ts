import { expect } from 'vitest'
import type { suggestionChanges } from '@/modules/optimization/domain/ats/result/persisted-findings'
import type {
  AtsEvaluationResult,
  Finding,
} from '@/modules/optimization/contracts/ats'
import { normalizeResumeFormData } from '@/modules/resume/contracts/schema/normalize'
import { buildAtsAssessmentInput } from '@/modules/optimization/domain/ats/assessment-input'
import { normalizeAtsEvaluationResult } from '@/modules/optimization/domain/ats/result'

export const resume = normalizeResumeFormData({
  basics: { name: '林', email: 'old@example.test' },
})

export function issue(
  field: string,
  label: string,
  before: string,
  after: string,
): Finding {
  const locate = {
    path: 'basics.' + field,
    fieldLabel: label,
    sectionLabel: '基本信息',
    itemLabel: null,
  }

  return {
    id: field,
    title: '核对' + label,
    locate,
    type: 'text',
    why: { summary: '需核对', evidence: [] },
    fix: {
      summary: '修正' + label,
      steps: [],
      suggestions: [
        {
          kind: 'replace_value',
          valueType: 'string',
          before,
          after,
          locate,
          fixed: false,
          reason: '检查' + label,
        },
      ],
    },
  }
}

export function report(id = 1, resumeId = 'resume'): AtsEvaluationResult {
  return {
    ...normalizeAtsEvaluationResult(
      {
        scores: {
          job_match: { score: 15, max: 25 },
          content_completeness: { score: 20, max: 25 },
          impact_quantification: { score: 12, max: 20 },
          ats_parsing: { score: 10, max: 15 },
          format_readability: { score: 12, max: 15 },
        },
      },
      buildAtsAssessmentInput(resume),
      '2026-01-01T00:00:00Z',
    ),
    id,
    resume_id: resumeId,
    created_at: '2026-01-01T00:00:00Z',
    user_id: 'reader',
    findings: {
      high: [issue('name', '姓名', '林', '林云')],
      medium: [],
      low: [],
    },
    fixChecklist: [
      { title: '核对姓名', id: 'name', option: 'required', isDone: false },
    ],
  }
}

// 模拟报告事务按原始定位返回持久化后的完整 findings，保留未选中项。
export async function appliedFindings(
  report: AtsEvaluationResult,
  changes: ReturnType<typeof suggestionChanges>,
) {
  const next = structuredClone(report.findings)

  for (const { severity, finding, index, id, after, expected } of changes) {
    const row = next[severity][finding]

    if (index === null || row?.id !== id) throw Error('报告位置不一致')

    const before = row.fix.suggestions[index]

    expect(before).toEqual(expected)
    row.fix.suggestions[index] = { ...before, fixed: true, after }
  }

  return next
}
