import { findCheckTerms } from '../terms'
import { checkIssueSignature } from '../targets'
import type { CheckSnapshot, CheckTarget, ResumeCheckIssue } from '../types'
import { modelIssue, proofreadResult, MAX_TARGETS } from './contract'
import { validCorrection } from './correction'

/** 严格解析模型返回，不修复畸形 JSON，也不把不可信输出转换成“没有问题”。 */
export function validateProofreadResponse(
  snapshot: CheckSnapshot,
  fields: CheckTarget[],
  content: string,
): ResumeCheckIssue[] {
  let parsed: unknown

  try {
    parsed = JSON.parse(content)
  } catch {
    throw new Error('AI 校对未返回完整的有效结果，请重试')
  }

  const result = proofreadResult.safeParse(parsed)

  if (!result.success) throw new Error('AI 校对结果无法与原文安全对应，请重试')

  const groups = new Map<string, ResumeCheckIssue>()
  let targetCount = 0

  for (const value of result.data.issues) {
    const { data: issue } = modelIssue.safeParse(value)

    if (!issue || !validCorrection(issue, fields)) continue

    const field = fields.find(
      (candidate) =>
        candidate.section === issue.section && candidate.path === issue.path,
    )

    if (!field) continue

    // 中文事实词（如岗位）仅提示核对，明确的错别字才提供一键替换。
    const canReplace =
      issue.category !== 'typo' ||
      findCheckTerms(issue.quote).some(
        (term) => term.from === issue.quote && term.to === issue.replacement,
      )

    const targets: CheckTarget[] = []
    let offset = 0
    let occurrence = 0

    while (offset <= field.quote.length - issue.quote.length) {
      const index = field.quote.indexOf(issue.quote, offset)

      if (index < 0) break

      const before = field.quote[index - 1] ?? ''
      const after = field.quote[index + issue.quote.length] ?? ''

      const insideToken =
        /[a-z]/i.test(issue.quote) &&
        (/[A-Za-z0-9_$+.#/@-]/.test(before) ||
          /[A-Za-z0-9_$+.#/@-]/.test(after))

      if (!insideToken)
        targets.push({ ...field, quote: issue.quote, occurrence })

      offset = index + issue.quote.length
      occurrence += 1
    }

    if (!targets.length || targetCount + targets.length > MAX_TARGETS) continue

    targetCount += targets.length

    const kind =
      issue.category === 'technical_term' ||
      issue.category === 'text_consistency'
        ? 'term'
        : 'spelling'

    const key = JSON.stringify([
      field.section,
      kind,
      issue.quote,
      issue.replacement,
    ])

    const previous = groups.get(key)

    const allTargets = [...(previous?.targets ?? []), ...targets]
      .filter(
        (target, index, all) =>
          all.findIndex(
            (candidate) =>
              candidate.path === target.path &&
              candidate.occurrence === target.occurrence,
          ) === index,
      )
      .sort(
        (a, b) =>
          a.path.localeCompare(b.path) ||
          (a.occurrence ?? 0) - (b.occurrence ?? 0),
      )

    groups.set(key, {
      id: `ai:${encodeURIComponent(key)}`,
      section: field.section,
      kind,
      severity: 'warning',
      source: 'ai',
      title: !canReplace
        ? '用词待核对'
        : kind === 'term'
          ? '术语写法待核对'
          : '文字拼写待核对',
      detail: canReplace
        ? `“${issue.quote}”可能应为“${issue.replacement}”，请结合原文核对。`
        : `请核对“${issue.quote}”是否符合原意。AI 无法确认该处是否有误。`,
      targets: allTargets,
      signature: checkIssueSignature(snapshot, allTargets),
      resolved: false,
      ...(canReplace ? { replacement: issue.replacement } : {}),
    })
  }

  return [...groups.values()].sort((a, b) => a.id.localeCompare(b.id))
}
