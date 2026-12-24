import { expect, test } from 'vitest'
import { buildAtsAssessmentInput } from '../assessment-input'
import { getResumeEvidenceStats } from '../evidence'
import { buildFieldCatalog } from '../result/field-catalog'
import { normalizeFindings } from '../result/normalize-findings'
import { normalizeScores } from '../result/evaluation'
import {
  ensureAtsFindingsHaveSuggestions,
  getAtsGrade,
  isSuggestionReadyToApply,
  normalizeAtsEvaluationResult,
} from '../result'
import {
  createBlankResume,
  parseResumeText,
} from '@/modules/import/domain/parse'

function assessment() {
  const { content } = parseResumeText(
    '林晓\nlin@example.org\n求职意向：前端开发\n工作经历\n青山公司 | 前端开发 | 2021-01 至今\n维护搜索\n自我评价：喜欢开源',
  )

  return buildAtsAssessmentInput(content)
}

const scores = {
  job_match: { score: 40, max: 100 },
  content_completeness: { score: 23.6, max: 25 },
  impact_quantification: { score: -3, max: 20 },
  ats_parsing: { score: 12, max: 15 },
  format_readability: { score: 9, max: 15, rationale: '排版清楚' },
}

test('评分遵循量表上限、下限和四舍五入，按实际栏目报告依据', () => {
  const input = assessment()

  const result = normalizeAtsEvaluationResult(
    { scores },
    input,
    '2026-01-01T00:00:00Z',
  )

  expect(result.meta.generated_at).toBe('2026-01-01T00:00:00Z')

  expect(result.scores.job_match).toMatchObject({ score: 25, max: 25 })
  expect(result.scores.impact_quantification.score).toBe(0)
  expect(result.scores.content_completeness.score).toBe(24)

  expect(result.summary).toMatchObject({
    overall_score: 70,
    grade: '良好',
    top_risks: [],
    next_actions: [],
  })

  expect(result.readabilityIndex).toMatchObject({
    score: 6,
    summary: '排版清楚',
  })

  expect(result.meta.assessment?.evaluatedSections).toEqual([
    '基本信息',
    '求职意向',
    '工作经历',
    '自我评价',
  ])

  expect(result.meta.assessment?.evidenceSignals).not.toContain(
    '教育背景已纳入本次评估',
  )

  expect([39, 40, 59, 60, 79, 80].map(getAtsGrade)).toEqual([
    '较低',
    '中等',
    '中等',
    '良好',
    '良好',
    '优秀',
  ])
})

test('缺少评分维度或收到无效分数时要求重新分析，不把失败当零分', () => {
  expect(() => normalizeScores(null)).toThrow('缺少评分数据')

  expect(() => normalizeScores({ ...scores, ats_parsing: undefined })).toThrow(
    'ats_parsing',
  )

  for (const score of ['12', Number.NaN, Infinity]) {
    expect(() => normalizeScores({ ...scores, job_match: { score } })).toThrow(
      '评分无效',
    )
  }
})

test('已有一种联系方式时不要求补第二种，空经历过滤后仍保留原始条目位置', () => {
  const resume = createBlankResume()

  resume.basics.name = 'Granular Resume'
  resume.basics.email = 'lin@example.org'
  resume.basics.customFields = [{ label: '主页', value: 'https://example.org' }]
  resume.work_experience.items = [
    {
      entryId: 'empty',
      companyName: '',
      position: '',
      workDuration: ['', ''],
      workInfo: '<p>&nbsp;</p>',
    },
    {
      entryId: 'active',
      companyName: '海风公司',
      position: '研发',
      workDuration: ['2020', '2021'],
      workInfo: '',
    },
  ]
  resume.hobbies.hobbies = [{ entryId: 'book', name: '读书' }]
  resume.skill_specialty.skills = [
    {
      entryId: 'js',
      label: 'JavaScript',
      displayType: 'text',
      proficiencyLevel: '熟练',
    },
  ]

  const input = buildAtsAssessmentInput(resume)
  const catalog = buildFieldCatalog(input)

  expect(input.scope).toMatchObject({
    hasCandidateName: false,
    hasContactMethod: true,
  })

  expect(input.scope.ignoredEmptySections).toContain('教育背景')
  expect(catalog.has('basics.phone')).toBe(false)
  expect(catalog.get('basics.email')?.rawValue).toBe('lin@example.org')

  expect(catalog.get('basics.customFields[0].value')?.locate.fieldLabel).toBe(
    '主页',
  )

  expect(catalog.has('work_experience.items[0].companyName')).toBe(false)

  expect(catalog.get('work_experience.items[1].companyName')?.rawValue).toBe(
    '海风公司',
  )

  expect(catalog.get('hobbies.hobbies[0].name')?.rawValue).toBe('读书')

  expect(catalog.get('skill_specialty.skills[0].label')?.rawValue).toBe(
    'JavaScript',
  )
})

test('空简历不产生证据，描述占比只统计有正文的经历，方向按岗位匹配', () => {
  expect(getResumeEvidenceStats(createBlankResume())).toEqual({
    evidenceCount: 0,
    substantiveRatio: 0,
    impactEvidenceRatio: 0,
    positioningConsistency: 0,
  })

  const { content } = parseResumeText(
    [
      '求职意向：前端开发',
      '教育背景',
      '青山大学 | 数学 | 本科',
      '工作经历',
      '海风公司 | 前端开发',
      '负责设计并开发版本对比工具，交付给团队后将复核时间降低了 30%',
      '项目经历',
      '项目名称：个人站 | 编辑',
      '撰写随笔',
      '校园经历',
      '社团名称：读书会 | 编辑',
      '实习经历',
      '青山公司 | 编辑',
    ].join('\n'),
  )

  expect(getResumeEvidenceStats(content)).toEqual({
    evidenceCount: 5,
    substantiveRatio: 0.5,
    impactEvidenceRatio: 0.5,
    positioningConsistency: 1,
  })

  content.job_intent.jobIntent = 'Java'
  expect(getResumeEvidenceStats(content).positioningConsistency).toBe(0)
  content.job_intent.jobIntent = ''
  expect(getResumeEvidenceStats(content).positioningConsistency).toBe(0.75)
})

const locate = {
  path: 'self_evaluation.content',
  fieldLabel: '模型传来的字段名',
}

const original = '<p>喜欢开源</p>'
const evidence = { locate, text: '喜欢开源', rawValue: original }

const suggestion = {
  kind: 'replace_text',
  valueType: 'html_string',
  locate,
  before: original,
  after: '<p>参与开源项目</p>',
}

const finding = {
  title: '说明贡献',
  locate,
  why: { evidence: [evidence] },
  fix: {
    summary: '补充贡献内容',
    steps: [' 写明项目 ', '写明项目', '说明职责'],
    suggestions: [suggestion],
  },
}

test('丢弃无依据、过期或错位的诊断，使用实际字段名和风险顺序构造行动清单', () => {
  const catalog = buildFieldCatalog(assessment())

  const findings = normalizeFindings(
    {
      high: [
        null,
        { ...finding, locate: { path: '不存在的字段' } },
        { ...finding, why: { evidence: [{ ...evidence, rawValue: '过期' }] } },
        {
          ...finding,
          why: {
            evidence: [
              {
                ...evidence,
                locate: { path: 'basics.name' },
                rawValue: '林晓',
              },
            ],
          },
        },
        finding,
      ],
      medium: [{ ...finding, title: '明确职责' }],
      low: [{ ...finding, title: '复核文案' }],
    },
    catalog,
  )

  expect(findings.high).toHaveLength(1)

  expect(findings.high[0]).toMatchObject({
    id: 'H-001',
    locate: { fieldLabel: '内容' },
    fix: {
      steps: ['写明项目', '说明职责'],
      suggestions: [
        { before: original, after: suggestion.after, fixed: false },
      ],
    },
  })

  const result = normalizeAtsEvaluationResult(
    { scores, findings },
    assessment(),
    '2026-01-01T00:00:00Z',
  )

  expect(result.summary.top_risks).toEqual(['说明贡献', '明确职责', '复核文案'])

  expect(result.summary.next_actions.map((action) => action.priority)).toEqual([
    0, 1, 2,
  ])

  expect(result.fixChecklist.map((item) => item.option)).toEqual([
    'required',
    'optional',
    'optional',
  ])

  expect(result.todo_items).toEqual(result.summary.top_risks)
})

test('建议已过期、类型错误或仅含空标签时，保留诊断并要求用户填写，不能直接应用', () => {
  const catalog = buildFieldCatalog(assessment())

  for (const changes of [
    { before: '旧版' },
    { after: '<p>&nbsp;</p>' },
    { valueType: 'number', after: 3 },
    { kind: 'unknown' },
    { locate: null },
  ]) {
    const fix = {
      steps: ['补充 <项目> & 职责。'],
      suggestions: [{ ...suggestion, ...changes }],
    }

    const result = normalizeFindings({ high: [{ ...finding, fix }] }, catalog)
    const [fallback] = result.high[0].fix.suggestions

    expect(fallback.after).toContain('&lt;项目&gt; &amp; 职责')
    expect(fallback.requiresUserInput).toBe(true)
    expect(isSuggestionReadyToApply(fallback)).toBe(false)
  }
})

test('旧报告缺少建议时仅按同字段证据补提示，已有修复状态和输入要求保留', () => {
  const base = { ...finding, id: 'old', fix: { steps: [], suggestions: [] } }

  const malformed = {
    ...base,
    why: { evidence: [null, { locate, text: '无原值' }] },
  }

  const stored = { ...suggestion, fixed: true, requiresUserInput: true }

  const restored = ensureAtsFindingsHaveSuggestions({
    high: [null, malformed, { ...base, id: ' ' }, base],
    low: [{ ...base, id: 'saved', fix: { suggestions: [{}, stored] } }],
  })

  expect(restored.high).toHaveLength(1)

  expect(restored.high[0].fix.suggestions[0]).toMatchObject({
    requiresUserInput: true,
    before: original,
  })

  expect(restored.low[0].fix.suggestions).toMatchObject([
    { fixed: true, requiresUserInput: true, after: suggestion.after },
  ])

  expect(restored.medium).toEqual([])
})
