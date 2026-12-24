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

  let current = true
  const confirm = vi.fn()

  const saved = structuredClone(findings)

  Object.assign(saved.high[0].fix.suggestions[0], {
    after: '阅读历史书籍',
    fixed: true,
  })

  const ports = {
    readPendingProgress: vi.fn(async () => [
      { ticket: 'ready', available: true, title: '明确阅读方向' },
      { ticket: 'changed', available: false, title: '已变化' },
    ]),
    recoverProgress: vi.fn(async () => ({ ...saved })),
    saveFields: vi.fn<
      Parameters<typeof createSuggestionAdoption>[1]['saveFields']
    >(async () => ({
      resume,
      progress: { status: 'saved', findings: { ...saved } },
    })),
    saveFindings: vi.fn<
      Parameters<typeof createSuggestionAdoption>[1]['saveFindings']
    >(async () => ({ ...saved })),
  } satisfies Parameters<typeof createSuggestionAdoption>[1]

  const session: Parameters<typeof createSuggestionAdoption>[0] = {
    guard: () => () => current,
    visible: vi.fn(),
    cachedFindings: () => undefined,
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
    leave: () => {
      current = false
    },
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
  const { adopt, ports, confirm, api, report } = example()

  await expect(adopt()).resolves.toMatchObject({ status: 'saved' })
  expect(ports.saveFields).toHaveBeenCalledOnce()
  expect(ports.saveFindings).not.toHaveBeenCalled()
  expect(confirm).toHaveBeenCalledOnce()

  expect(confirm.mock.calls[0][1].high[0].fix.suggestions[0]).toMatchObject({
    fixed: true,
    after: '阅读历史书籍',
  })

  expect(api.appliedSuggestionDrafts(report)).toBeUndefined()
})

it('联合保存拒绝或回执无法确认时，不回退到单独写入报告', async () => {
  const { adopt, ports, api, report, confirm } = example()

  ports.saveFields.mockRejectedValueOnce(Error('保存依据已变化'))
  await expect(adopt()).rejects.toThrow('保存依据已变化')
  expect(ports.saveFindings).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
  expect(api.appliedSuggestionDrafts(report)).toBeUndefined()
})

it('联合保存期间切号，迟到的回执不更新当前账号状态', async () => {
  const { adopt, leave, ports, confirm } = example()
  const saving = adopt()

  leave()
  await expect(saving).resolves.toEqual({ status: 'account-changed' })
  expect(confirm).not.toHaveBeenCalled()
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

it('保存期间报告已经刷新，旧联合回执不能覆盖相同编号的新报告', async () => {
  const { adopt, ports, session, report, confirm } = example()
  const saving = adopt()

  session.cachedFindings = () => structuredClone(report.findings)

  await expect(saving).resolves.toEqual({ status: 'report-conflict' })
  expect(ports.saveFields).toHaveBeenCalledOnce()
  expect(ports.saveFindings).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})

it('正文已同步但服务端拒绝补记，不再写正文，也不把冲突显示为成功', async () => {
  const { resume, ports, adopt, confirm } = example()

  resume.hobbies.hobbies[1].name = '阅读历史书籍'
  ports.saveFindings.mockResolvedValueOnce(null)

  const saved = vi.fn()

  await expect(adopt(saved)).resolves.toEqual({ status: 'sync-conflict' })
  expect(saved).not.toHaveBeenCalled()
  expect(ports.saveFields).not.toHaveBeenCalled()
  expect(ports.saveFindings).toHaveBeenCalledOnce()
  expect(confirm).not.toHaveBeenCalled()
})

it('已在其他窗口同步相同内容时只核实报告，失败后保留本页的重试依据', async () => {
  const { adopt, ports, resume, report, api, edits } = example()

  resume.hobbies.hobbies[1].name = '阅读历史书籍'
  ports.saveFindings.mockRejectedValueOnce(Error('写入中断'))

  const saved = vi.fn()

  await expect(adopt(saved)).resolves.toMatchObject({ status: 'sync-failed' })
  expect(saved).not.toHaveBeenCalled()
  expect(ports.saveFields).not.toHaveBeenCalled()
  expect(ports.saveFindings).toHaveBeenCalledOnce()
  expect(api.appliedSuggestionDrafts(report)).toEqual(edits)
})

it('自定义正文已存但报告未确认，同页重试只补记报告，原始定位与用户修改一并传给保存端', async () => {
  const { adopt, resume, ports, api, report, edits } = example()

  ports.saveFields.mockResolvedValueOnce({
    resume,
    progress: { status: 'pending' },
  })

  await expect(adopt()).resolves.toMatchObject({ status: 'report-pending' })

  expect(ports.saveFields).toHaveBeenCalledWith(
    expect.objectContaining({ resumeId: 'resume' }),
    [edits['H-001:0']],
    expect.any(Function),
    report,
    [
      expect.objectContaining({
        severity: 'high',
        finding: 0,
        index: 0,
        after: '阅读历史书籍',
        expected: expect.objectContaining({ after: '阅读' }),
      }),
    ],
  )

  expect(api.appliedSuggestionDrafts(report)).toEqual(edits)
  expect(ports.saveFindings).not.toHaveBeenCalled()
  resume.hobbies.hobbies[1].name = '阅读历史书籍'
  await expect(adopt()).resolves.toMatchObject({ status: 'synced' })
  expect(ports.saveFields).toHaveBeenCalledOnce()
  expect(ports.saveFindings).toHaveBeenCalledOnce()
})

it('重新进入只显示可恢复的项目，用户确认后按所见回执补记，不再保存正文', async () => {
  const { api, report, ports, confirm } = example()
  const pending = await api.inspectProgress(report)

  expect(pending).toMatchObject({ titles: ['明确阅读方向'], changed: true })
  expect(ports.recoverProgress).not.toHaveBeenCalled()
  await pending!.confirm()

  expect(ports.recoverProgress).toHaveBeenCalledExactlyOnceWith(report, [
    'ready',
  ])

  expect(ports.saveFields).not.toHaveBeenCalled()
  expect(confirm).toHaveBeenCalledOnce()

  expect(confirm.mock.calls[0][1].high[0].fix.suggestions[0]).toMatchObject({
    fixed: true,
    after: '阅读历史书籍',
  })
})

it('所有待办原文均已变更时只提示失效，无法提交任何旧回执', async () => {
  const { api, report, ports, confirm } = example()

  ports.readPendingProgress.mockResolvedValueOnce([
    { ticket: 'stale', available: false, title: '原文已改' },
  ])

  const pending = await api.inspectProgress(report)

  expect(pending).toMatchObject({ titles: [], changed: true })
  await expect(pending!.confirm()).rejects.toThrow('报告已变化')
  expect(ports.recoverProgress).not.toHaveBeenCalled()
  expect(ports.saveFields).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})

it('查询待办期间切换账号或重载报告，迟到的待办不可见', async () => {
  const { api, report, session, leave, ports } = example()
  const first = api.inspectProgress(report)

  session.visible = () => ({ ...report, findings: { ...report.findings } })
  await expect(first).resolves.toBeNull()
  session.visible = () => report

  const second = api.inspectProgress(report)

  leave()
  await expect(second).resolves.toBeNull()
  expect(ports.readPendingProgress).toHaveBeenCalledTimes(2)
  expect(ports.recoverProgress).not.toHaveBeenCalled()
})

it('账号离开或同号报告重新读取，旧确认均失效', async () => {
  const { api, report, ports, session, leave } = example()
  const pending = await api.inspectProgress(report)

  session.visible = () => ({ ...report, findings: { ...report.findings } })
  await expect(pending!.confirm()).rejects.toThrow('报告已变化')
  session.visible = () => report
  leave()
  expect(await api.inspectProgress(report)).toBeNull()
  await expect(pending!.confirm()).rejects.toThrow('报告已变化')
  expect(ports.recoverProgress).not.toHaveBeenCalled()
})

it('确认请求失败不报告成功，切换账号后迟到的结果也不能覆盖页面', async () => {
  const { api, report, ports, confirm, leave } = example()
  const pending = await api.inspectProgress(report)

  ports.recoverProgress.mockRejectedValueOnce(Error('回执丢失'))
  await expect(pending!.confirm()).rejects.toThrow('回执丢失')

  const result = pending!.confirm()

  leave()
  await result
  expect(confirm).not.toHaveBeenCalled()
})
