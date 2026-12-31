// @vitest-environment jsdom
import { it, afterEach, expect, vi } from 'vitest'
import { buildResumeSnapshot } from '@/modules/resume/domain/history/build-snapshot'
import {
  buildProofreadFields,
  proofreadResume,
} from '@/modules/optimization/flows/proofread'
import { validateProofreadResponse } from '../../../domain/checks/proofread/response'

const { callLLM } = vi.hoisted(() => ({ callLLM: vi.fn() }))

vi.mock('@/modules/model/flows/client', () => ({ callLLM }))

const text =
  '前端 团队协做 developement Javscript JS Javscript-x Javscript GitHub github 参与 20'

const snapshot = (workInfo = text) =>
  buildResumeSnapshot({
    templateBinding: {
      source: 'official',
      templateId: 'default',
      templateVersion: 3,
    },
    order: ['work_experience'],
    basics: { name: '敏感姓名', phone: '手机' },
    work_experience: {
      items: [
        { entryId: 'work', workInfo, companyName: '公司' },
        { entryId: 'hide', hidden: true, workInfo: '隐藏内容' },
      ],
    },
  })

const issue = {
  section: 'work_experience',
  path: '/items/@work/workInfo',
  quote: 'Javscript',
  replacement: 'JavaScript',
  category: 'technical_term',
  confidence: 0.99,
}

function validate(issues: unknown[], source = text) {
  const cv = snapshot(source)

  return validateProofreadResponse(
    cv,
    buildProofreadFields(cv),
    JSON.stringify({ issues }),
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

it('只发送可见字段，完整接收流后去重，跳过标识符中的命中并保留原文位置', async () => {
  const json = JSON.stringify({ issues: [issue, issue] })

  callLLM.mockResolvedValueOnce([
    { content: json.slice(0, 9) },
    { content: json.slice(9), finishReason: 'stop' },
  ])

  const result = await proofreadResume(snapshot(), new AbortController())
  const sent = JSON.parse(callLLM.mock.calls[0][0].messages[1].content)

  expect(sent.fields).toEqual([
    { section: issue.section, path: issue.path, text },
  ])

  expect(result).toHaveLength(1)

  expect(result[0]).toMatchObject({
    severity: 'warning',
    kind: 'term',
    replacement: 'JavaScript',
    targets: [
      { occurrence: 0, entryId: 'work' },
      { occurrence: 2, entryId: 'work' },
    ],
  })

  expect(result[0].signature).toBeTruthy()
})

it('只允许明确错词与原文已有的写法，岗位差异仅核对，低置信度忽略', () => {
  const suggestions = validate([
    { ...issue, category: 'typo', quote: '前端', replacement: '后端' },
    { ...issue, category: 'typo', quote: '团队协做', replacement: '团队协作' },
    {
      ...issue,
      category: 'english_spelling',
      quote: 'developement',
      replacement: 'development',
    },
    {
      ...issue,
      category: 'text_consistency',
      quote: 'github',
      replacement: 'GitHub',
    },
    { ...issue, confidence: 0.94 },
  ])

  expect(suggestions).toHaveLength(4)

  expect(
    suggestions.find((i) => i.targets[0].quote === '前端'),
  ).not.toHaveProperty('replacement')

  expect(suggestions.map((i) => i.replacement)).toEqual(
    expect.arrayContaining(['团队协作', 'GitHub', 'development']),
  )
})

it.each([
  { confidence: 1.1 },
  { extra: true },
  { quote: '不在原文' },
  { path: '/companyName' },
  { category: 'rewrite' },
  { quote: '参与', replacement: '主导' },
  { quote: '20', replacement: '30' },
  { quote: 'JS', replacement: 'JS' },
  { quote: 'JS', replacement: 'Js', category: 'text_consistency' },
  {
    quote: 'developement',
    replacement: 'development!',
    category: 'english_spelling',
  },
  { quote: '前端', replacement: '专科<>', category: 'typo' },
  { quote: '', replacement: 'anything' },
  { replacement: 'x'.repeat(41) },
])('单条无效建议不影响其他有效结果 %o', (patch) => {
  expect(validate([{ ...issue, ...patch }, issue])).toEqual(validate([issue]))
})

it('不限定英文错拼及技术术语词典，中文陌生词只提示核对', () => {
  const result = validate(
    [
      {
        ...issue,
        category: 'english_spelling',
        quote: 'schedulling',
        replacement: 'scheduling',
      },
      { ...issue, quote: 'Kafak', replacement: 'Kafka' },
      {
        ...issue,
        quote: '优化算发',
        replacement: '优化算法',
        category: 'typo',
      },
      null,
    ],
    'schedulling Kafak 优化算发',
  )

  expect(result.map((x) => x.replacement)).toEqual(
    expect.arrayContaining(['scheduling', 'Kafka']),
  )

  expect(result).toHaveLength(3)
})

it('拒绝畸形 JSON、额外字段、超限结果，忽略只命中代码标识符的建议', () => {
  const cv = snapshot()

  const parse = (s: string) =>
    validateProofreadResponse(cv, buildProofreadFields(cv), s)

  for (const malformed of ['', '{', 'x'.repeat(32001)])
    expect(() => parse(malformed)).toThrow('完整的有效结果')

  for (const invalid of ['{}', '{"issues":[],"extra":0}']) {
    expect(() => parse(invalid)).toThrow('安全对应')
  }

  expect(() => validate(Array(31).fill(issue))).toThrow('安全对应')
  expect(validate([issue], 'Javscript-x')).toEqual([])
  expect(validate([issue], 'Javscript '.repeat(61))).toEqual([])

  expect(() => buildProofreadFields(snapshot('字'.repeat(12001)))).toThrow(
    '分段',
  )
})

it.each([
  ['length', '{}', '截断'],
  ['', '{}', '中断'],
  ['stop', 'x'.repeat(32001), '过长'],
])('流结束状态 %s', async (finish_reason, content, reason) => {
  callLLM.mockResolvedValueOnce([{ content, finishReason: finish_reason }])

  await expect(
    proofreadResume(snapshot(), new AbortController()),
  ).rejects.toThrow(reason)
})

it('无正文不请求，外部取消和超时均中止模型请求', async () => {
  expect(await proofreadResume(snapshot(''), new AbortController())).toEqual([])

  const controller = new AbortController()

  controller.abort()

  await expect(proofreadResume(snapshot(), controller)).rejects.toMatchObject({
    name: 'AbortError',
  })

  expect(callLLM).not.toHaveBeenCalled()

  for (const manual of [true, false]) {
    const control = new AbortController()
    let started!: () => void

    const ready = new Promise<void>((resolve) => {
      started = resolve
    })

    const timeout = new AbortController()

    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(timeout.signal)

    callLLM.mockImplementationOnce((_request, signal: AbortSignal) => {
      started()

      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason)),
      )
    })

    const task = proofreadResume(snapshot(), control)

    await ready

    const rejected = expect(task).rejects.toThrow(manual ? '已取消' : '超时')

    if (manual) control.abort()
    else timeout.abort(new DOMException('', 'TimeoutError'))

    await rejected
    expect(callLLM.mock.calls.at(-1)![1].aborted).toBe(true)
  }
})
