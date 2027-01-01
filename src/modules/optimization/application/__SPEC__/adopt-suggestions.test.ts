import { it, expect, vi } from 'vitest'
import { createBlankResume } from '@/modules/import/domain/parse'
import { buildAtsAssessmentInput } from '../../domain/ats/assessment-input'
import { buildFieldCatalog } from '../../domain/ats/result/field-catalog'
import { normalizeFindings } from '../../domain/ats/result/normalize-findings'
import { normalizeAtsEvaluationResult } from '../../domain/ats/result/evaluation'
import {
  planSuggestionEdits,
  reviewSuggestions,
} from '../../domain/ats/result/selection'
import { createSuggestionAdoption } from '../adopt-suggestions'

function example() {
  const resume = createBlankResume()

  resume.hobbies.hobbies = [
    { entryId: 'excluded', name: '游泳', hidden: true },
    { entryId: 'first', name: '读书' },
    { entryId: 'second', name: '读书' },
  ]

  const input = buildAtsAssessmentInput(resume)
  const catalog = buildFieldCatalog(input)
  const locate = { path: 'hobbies.hobbies[1].name', entryId: 'untrusted' }

  const findings = normalizeFindings(
    {
      high: [
        {
          title: '明确阅读方向',
          locate,
          why: { evidence: [{ locate, text: '读书', rawValue: '读书' }] },
          fix: {
            suggestions: [
              {
                kind: 'replace_value',
                valueType: 'string',
                before: '读书',
                after: '阅读',
                locate,
              },
            ],
          },
        },
      ],
    },
    catalog,
  )

  const scores = {
    job_match: { score: 19, max: 25 },
    content_completeness: { score: 20, max: 25 },
    impact_quantification: { score: 14, max: 20 },
    ats_parsing: { score: 12, max: 15 },
    format_readability: { score: 10, max: 15 },
  }

  const raw = {
    ...normalizeAtsEvaluationResult({ scores, findings }, input, '2026-12-21'),
    id: 1,
    user_id: 'owner',
    resume_id: 'resume',
    created_at: '2026-12-21',
  }

  const confirm = vi.fn()

  const saved = structuredClone(findings)

  Object.assign(saved.high[0].fix.suggestions[0], {
    after: '阅读历史书籍',
    fixed: true,
  })

  const ports = {
    saveFields: vi.fn<
      Parameters<typeof createSuggestionAdoption>[1]['saveFields']
    >(async () => ({
      resume,
      progress: { ...saved },
    })),
    saveFindings: vi.fn<
      Parameters<typeof createSuggestionAdoption>[1]['saveFindings']
    >(async () => ({ ...saved })),
  } satisfies Parameters<typeof createSuggestionAdoption>[1]

  const session: Parameters<typeof createSuggestionAdoption>[0] = {
    visible: vi.fn(),
    confirm,
  }

  const api = createSuggestionAdoption(session, ports)
  const report = api.normalizeReport(raw)

  session.visible = () => report

  const suggestion = report.findings.high[0].fix.suggestions[0]
  const edits = { 'H-001:0': { ...suggestion, after: '阅读历史书籍' } }

  const target = {
    resumeId: report.resume_id,
    resumeType: 'online' as const,
    resume,
  }

  return {
    resume,
    report,
    suggestion,
    edits,
    ports,
    catalog,
    api,
    confirm,
    session,
    adopt: (saved = vi.fn()) =>
      api.adoptSuggestions(target, report, edits, saved),
  }
}

it('报告从原始条目取得身份，隐藏项不进入模型，过滤后仍使用原下标', () => {
  const { report, suggestion, catalog, resume, edits } = example()

  expect(catalog.has('hobbies.hobbies[0].name')).toBe(false)

  expect(suggestion.locate).toMatchObject({
    path: 'hobbies.hobbies[1].name',
    entryId: 'first',
  })

  expect(planSuggestionEdits(report.findings, resume, edits).fields).toEqual([
    edits['H-001:0'],
  ])

  expect(() =>
    planSuggestionEdits(report.findings, resume, {
      ...edits,
      'unknown:0': suggestion,
    }),
  ).toThrow('原文已变化')
})

it.each(['同值换序', '条目隐藏', '旧报告缺少身份', '改写时替换身份'])(
  '%s 时即使字段与预期相同也不能写入或补记',
  async (scenario) => {
    const { report, resume, edits, suggestion, adopt, ports } = example()
    const items = resume.hobbies.hobbies

    if (scenario === '同值换序') [items[1], items[2]] = [items[2], items[1]]
    if (scenario === '条目隐藏') items[1].hidden = true
    if (scenario === '旧报告缺少身份') delete suggestion.locate.entryId
    if (scenario === '改写时替换身份')
      edits['H-001:0'].locate = { ...suggestion.locate, entryId: 'other' }

    items[1].name = edits['H-001:0'].after

    expect(reviewSuggestions(report.findings, resume, edits)[0]).toMatchObject({
      stale: true,
      synced: false,
      ready: false,
    })

    await expect(adopt()).rejects.toThrow('原文已变化')
    expect(ports.saveFields).not.toHaveBeenCalled()
    expect(ports.saveFindings).not.toHaveBeenCalled()
  },
)

it('云端保存直接采用同一回执中的报告，无额外补记和草稿', async () => {
  const { adopt, ports, confirm } = example()

  await expect(adopt()).resolves.toBe(true)
  expect(ports.saveFields).toHaveBeenCalledOnce()
  expect(ports.saveFindings).not.toHaveBeenCalled()
  expect(confirm).toHaveBeenCalledOnce()

  expect(confirm.mock.calls[0][1].high[0].fix.suggestions[0]).toMatchObject({
    fixed: true,
    after: '阅读历史书籍',
  })
})

it('联合保存拒绝或回执无法确认时，不回退到单独写入报告', async () => {
  const { adopt, ports, confirm } = example()

  ports.saveFields.mockRejectedValueOnce(Error('保存依据已变化'))
  await expect(adopt()).rejects.toThrow('保存依据已变化')
  expect(ports.saveFindings).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})

it('联合保存期间换报告，原报告记录进度但不覆盖新简历', async () => {
  const { adopt, session, ports, confirm } = example()
  const update = vi.fn()
  const saving = adopt(update)

  session.visible = () => null
  await expect(saving).resolves.toBe(false)
  expect(update).not.toHaveBeenCalled()

  expect(confirm).toHaveBeenCalledWith(
    1,
    expect.objectContaining({ high: expect.any(Array) }),
  )

  expect(ports.saveFindings).not.toHaveBeenCalled()
})

it('报告不属于当前简历时不提交正文或进度', async () => {
  const { report, adopt, ports } = example()

  report.resume_id = 'other'
  await expect(adopt()).rejects.toThrow('报告和当前简历不匹配')
  expect(ports.saveFields).not.toHaveBeenCalled()
  expect(ports.saveFindings).not.toHaveBeenCalled()
})

it('报告切换后不能用另一份报告的选择提交正文', async () => {
  const { session, report, adopt, ports, confirm } = example()

  session.visible = () => ({
    ...report,
    id: 2,
    findings: { ...report.findings },
  })

  await expect(adopt()).rejects.toThrow('报告已切换')
  expect(ports.saveFields).not.toHaveBeenCalled()
  expect(ports.saveFindings).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})

it('旧报告过滤无效项后，按问题编号仅更新用户确认的建议', async () => {
  const { api, report, adopt, ports } = example()
  const suggestions = report.findings.high[0].fix.suggestions

  suggestions.unshift({} as (typeof suggestions)[number])
  suggestions.push({ ...suggestions[1], after: '未选项' })
  Object.assign(report, api.normalizeReport(report))
  await expect(adopt()).resolves.toBe(true)

  expect(ports.saveFields.mock.calls[0][3]).toEqual([
    {
      severity: 'high',
      id: 'H-001',
      suggestions: [
        expect.objectContaining({ after: '阅读历史书籍', fixed: true }),
        expect.objectContaining({ after: '未选项', fixed: false }),
      ],
    },
  ])
})

it('原文已经改过，报告失败后原位重试不重复提交正文', async () => {
  const { resume, ports, adopt, confirm } = example()

  resume.hobbies.hobbies[1].name = '阅读历史书籍'
  ports.saveFindings.mockRejectedValueOnce(new Error('报告暂不可用'))
  await expect(adopt()).rejects.toThrow('报告暂不可用')
  expect(confirm).not.toHaveBeenCalled()
  await expect(adopt()).resolves.toBe(true)
  expect(ports.saveFields).not.toHaveBeenCalled()
  expect(ports.saveFindings).toHaveBeenCalledTimes(2)
  expect(confirm).toHaveBeenCalledOnce()
})
